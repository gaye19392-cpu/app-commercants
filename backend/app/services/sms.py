"""Envoi des SMS de rappel, derrière une interface interchangeable.

- LogSmsProvider : n'envoie rien, écrit le message dans les journaux (développement, tests,
  démonstration avec les numéros de test Supabase).
- TwilioSmsProvider : API REST de Twilio.
- OrangeSmsProvider : API SMS d'Orange (developer.orange.com), opérateur sénégalais. Sert
  aussi aux codes de connexion, via le hook « Send SMS » de Supabase (app/api/hooks.py).

Pour brancher un autre fournisseur (opérateur local, agrégateur sénégalais…), écrire une
classe avec la même méthode `send` et l'ajouter dans `get_sms_provider`.
"""

import base64
import logging
import time
import uuid
from dataclasses import dataclass
from typing import Protocol
from urllib.parse import quote

import httpx

from app.core.config import Settings, get_settings

logger = logging.getLogger("app.sms")


class SmsError(Exception):
    """Échec d'envoi (réessayable ou non : le rappel passe en « failed »)."""


class SmsProvider(Protocol):
    async def send(self, to: str, body: str) -> str:
        """Envoie le SMS et renvoie la référence du fournisseur."""
        ...


class LogSmsProvider:
    async def send(self, to: str, body: str) -> str:
        ref = f"log-{uuid.uuid4().hex[:12]}"
        # Le numéro est masqué dans les journaux (donnée personnelle du client).
        logger.info(
            "sms_simulated", extra={"to": f"{to[:6]}…{to[-2:]}", "chars": len(body), "ref": ref}
        )
        return ref


@dataclass
class TwilioSmsProvider:
    account_sid: str
    auth_token: str
    messaging_service_sid: str
    transport: httpx.AsyncBaseTransport | None = None

    async def send(self, to: str, body: str) -> str:
        url = f"https://api.twilio.com/2010-04-01/Accounts/{self.account_sid}/Messages.json"
        async with httpx.AsyncClient(timeout=15, transport=self.transport) as client:
            response = await client.post(
                url,
                auth=(self.account_sid, self.auth_token),
                data={"To": to, "MessagingServiceSid": self.messaging_service_sid, "Body": body},
            )
        if response.status_code >= 400:
            raise SmsError(f"Twilio {response.status_code}")
        return str(response.json().get("sid", ""))


ORANGE_API = "https://api.orange.com"

# Jeton OAuth d'Orange (valable environ 1 h) partagé entre les envois : un SMS de connexion
# doit partir vite (Supabase attend la réponse du hook quelques secondes seulement).
_orange_tokens: dict[str, tuple[str, float]] = {}


@dataclass
class OrangeSmsProvider:
    client_id: str
    client_secret: str
    sender: str = "tel:+2210000"
    sender_name: str | None = None
    transport: httpx.AsyncBaseTransport | None = None
    timeout: float = 4.0

    async def _token(self, client: httpx.AsyncClient, *, fresh: bool = False) -> str:
        cached = _orange_tokens.get(self.client_id)
        if cached and not fresh and cached[1] > time.monotonic():
            return cached[0]
        basic = base64.b64encode(f"{self.client_id}:{self.client_secret}".encode()).decode()
        response = await client.post(
            f"{ORANGE_API}/oauth/v3/token",
            headers={"Authorization": f"Basic {basic}", "Accept": "application/json"},
            data={"grant_type": "client_credentials"},
        )
        if response.status_code >= 400:
            raise SmsError(f"Orange OAuth {response.status_code}")
        body = response.json()
        token = str(body["access_token"])
        # Marge d'une minute avant l'expiration annoncée.
        ttl = max(int(body.get("expires_in", 3600)) - 60, 60)
        _orange_tokens[self.client_id] = (token, time.monotonic() + ttl)
        return token

    async def send(self, to: str, body: str) -> str:
        request: dict[str, object] = {
            "address": f"tel:{to}",
            "senderAddress": self.sender,
            "outboundSMSTextMessage": {"message": body},
        }
        if self.sender_name:
            request["senderName"] = self.sender_name
        url = f"{ORANGE_API}/smsmessaging/v1/outbound/{quote(self.sender, safe='')}/requests"
        async with httpx.AsyncClient(timeout=self.timeout, transport=self.transport) as client:
            for attempt in range(2):
                token = await self._token(client, fresh=attempt > 0)
                response = await client.post(
                    url,
                    headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
                    json={"outboundSMSMessageRequest": request},
                )
                # Jeton expiré ou révoqué : on en redemande un, une seule fois.
                if response.status_code == 401 and attempt == 0:
                    continue
                break
        if response.status_code >= 400:
            # 403 : souvent plus de SMS dans le forfait (à racheter sur developer.orange.com).
            # La raison donnée par Orange (code et texte, jamais de secret) aide à trancher.
            raise SmsError(f"Orange SMS {response.status_code}{_orange_reason(response)}")
        data = response.json().get("outboundSMSMessageRequest", {})
        return (
            str(data.get("resourceURL", "")).rsplit("/", 1)[-1] or f"orange-{uuid.uuid4().hex[:12]}"
        )


def _orange_reason(response: httpx.Response) -> str:
    """« : POL3003 Policy error (Insufficient credit) » à partir de la réponse d'erreur d'Orange."""
    try:
        body = response.json()
    except ValueError:
        return ""
    if not isinstance(body, dict):
        return ""
    parts: list[str] = []
    request_error = body.get("requestError")
    if isinstance(request_error, dict):
        for exc in request_error.values():
            if isinstance(exc, dict):
                text = str(exc.get("text", ""))
                for i, var in enumerate(exc.get("variables") or [], start=1):
                    text = text.replace(f"%{i}", str(var))
                parts += [str(exc.get("messageId", "")), text]
    else:
        parts += [str(body.get(k, "")) for k in ("code", "message", "description")]
    reason = " ".join(p for p in parts if p).strip()
    return f" : {reason[:200]}" if reason else ""


def get_sms_provider(settings: Settings | None = None) -> SmsProvider:
    settings = settings or get_settings()
    if settings.sms_provider == "orange":
        if not (settings.orange_client_id and settings.orange_client_secret):
            raise RuntimeError("SMS_PROVIDER=orange : identifiants Orange manquants")
        return OrangeSmsProvider(
            settings.orange_client_id,
            settings.orange_client_secret,
            sender=settings.orange_sms_sender,
            sender_name=settings.orange_sms_sender_name,
        )
    if settings.sms_provider == "twilio":
        if not (
            settings.twilio_account_sid
            and settings.twilio_auth_token
            and settings.twilio_messaging_service_sid
        ):
            raise RuntimeError("SMS_PROVIDER=twilio : identifiants Twilio manquants")
        return TwilioSmsProvider(
            settings.twilio_account_sid,
            settings.twilio_auth_token,
            settings.twilio_messaging_service_sid,
        )
    return LogSmsProvider()
