"""Envoi des SMS de rappel, derrière une interface interchangeable.

- LogSmsProvider : n'envoie rien, écrit le message dans les journaux (développement, tests,
  démonstration avec les numéros de test Supabase).
- TwilioSmsProvider : API REST de Twilio (mêmes identifiants que pour Supabase Auth).

Pour brancher un autre fournisseur (opérateur local, agrégateur sénégalais…), écrire une
classe avec la même méthode `send` et l'ajouter dans `get_sms_provider`.
"""

import logging
import uuid
from dataclasses import dataclass
from typing import Protocol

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


def get_sms_provider(settings: Settings | None = None) -> SmsProvider:
    settings = settings or get_settings()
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
