"""Prestataires de paiement en ligne (page de paiement hébergée chez eux).

PayTech (https://docs.intech.sn/doc_paytech.php) — utilisé en priorité :
- Création : POST https://paytech.sn/api/payment/request-payment, en-têtes API_KEY et
  API_SECRET → success = 1, token, redirect_url. env = test (montant débité de 100 à
  150 F quel que soit le prix) ou prod (compte activé).
- Notification (IPN) : POST formulaire, type_event sale_complete | sale_canceled,
  item_price, ref_command, token, hmac_compute = HMAC-SHA256(API_SECRET,
  « item_price|ref_command|API_KEY »). C'est la source de vérité pour PayTech.

PayDunya, « Paiement avec redirection » (API HTTP/JSON) :

Documentation : https://developers.paydunya.com/doc/FR/http_json
- Création : POST {base}/checkout-invoice/create → response_code "00", response_text =
  adresse de la page de paiement, token.
- Vérification : GET {base}/checkout-invoice/confirm/{token} → status pending | completed |
  cancelled | failed. C'est la seule source de vérité : une notification (IPN) n'est jamais
  crue sans cette vérification.
- IPN : POST application/x-www-form-urlencoded, champs « data[...] » ; data[hash] = SHA-512
  de la clé principale (MasterKey).
"""

import hashlib
import hmac
import json
import logging
from dataclasses import dataclass
from typing import Any, Protocol

import httpx

from app.core.config import Settings, get_settings

logger = logging.getLogger("app.payments")


class PaymentProviderError(Exception):
    """Le prestataire a refusé ou n'a pas répondu."""


@dataclass(frozen=True)
class Checkout:
    token: str
    url: str


@dataclass(frozen=True)
class Notification:
    """Notification authentique. status / amount absents : redemander l'état (PayDunya)."""

    token: str
    status: str | None = None
    amount: int | None = None


@dataclass(frozen=True)
class Confirmation:
    status: str  # pending | completed | cancelled | failed
    total_amount: int
    receipt_url: str | None


class PaymentProvider(Protocol):
    name: str

    async def create_checkout(
        self,
        *,
        amount: int,
        description: str,
        items: list[dict[str, Any]],
        custom_data: dict[str, str],
        reference: str,
        phone: str | None,
        return_url: str,
        cancel_url: str,
        callback_url: str,
    ) -> Checkout: ...

    async def confirm(self, token: str) -> Confirmation: ...

    def read_notification(self, body: bytes, content_type: str) -> Notification | None:
        """Notification vérifiée (signature), ou None si elle n'est pas authentique."""
        ...


def form_fields(body: bytes, content_type: str) -> dict[str, str]:
    """Champs d'un formulaire (ou d'un JSON) ; « data[a][b] » devient « a.b »."""
    from urllib.parse import parse_qsl

    if "json" in content_type:
        try:
            data = json.loads(body or b"{}")
        except ValueError:
            return {}
        return {k: str(v) for k, v in data.items()} if isinstance(data, dict) else {}
    out: dict[str, str] = {}
    for key, value in parse_qsl(body.decode("utf-8", "replace"), keep_blank_values=True):
        if key.startswith("data["):
            key = ".".join(key[5:].rstrip("]").split("]["))
        out[key] = value
    return out


class PayTechProvider:
    name = "paytech"
    base = "https://paytech.sn/api"

    def __init__(self, settings: Settings) -> None:
        assert settings.paytech_enabled
        self._key = settings.paytech_api_key or ""
        self._secret = settings.paytech_api_secret or ""
        self._env = "prod" if settings.paytech_env == "prod" else "test"
        self._headers = {
            "API_KEY": self._key,
            "API_SECRET": self._secret,
            "Accept": "application/json",
        }

    async def _call(
        self, method: str, path: str, body: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        try:
            async with httpx.AsyncClient(timeout=20) as client:
                r = await client.request(
                    method, f"{self.base}{path}", json=body, headers=self._headers
                )
            data: dict[str, Any] = r.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise PaymentProviderError(type(exc).__name__) from exc
        return data

    async def create_checkout(
        self,
        *,
        amount: int,
        description: str,
        items: list[dict[str, Any]],
        custom_data: dict[str, str],
        reference: str,
        phone: str | None,
        return_url: str,
        cancel_url: str,
        callback_url: str,
    ) -> Checkout:
        data = await self._call(
            "POST",
            "/payment/request-payment",
            {
                "item_name": (items[0]["name"] if items else description)[:100],
                "item_price": amount,
                "currency": "XOF",
                "ref_command": reference,
                "command_name": description[:200],
                "env": self._env,
                "ipn_url": callback_url,
                "success_url": return_url,
                "cancel_url": cancel_url,
                "custom_field": json.dumps(custom_data),
            },
        )
        if str(data.get("success")) != "1" or not data.get("token"):
            logger.warning("paytech_refus", extra={"message": str(data.get("message"))[:120]})
            raise PaymentProviderError(str(data.get("message"))[:120])
        return Checkout(
            token=str(data["token"]), url=str(data.get("redirect_url") or data.get("redirectUrl"))
        )

    async def confirm(self, token: str) -> Confirmation:
        """État d'un paiement. Le format de réponse n'est pas décrit dans la documentation :
        lecture prudente ; en cas de doute, « pending » (la notification fera foi)."""
        data = await self._call("GET", f"/payment/get-status?token_payment={token}")
        raw = str(
            data.get("status")
            or data.get("state")
            or (data.get("payment") or {}).get("status")
            or ""
        ).lower()
        status = {
            "sale_complete": "completed",
            "completed": "completed",
            "success": "completed",
            "sale_canceled": "cancelled",
            "canceled": "cancelled",
            "cancelled": "cancelled",
            "failed": "failed",
        }.get(raw, "pending")
        amount = int(
            float(data.get("item_price") or (data.get("payment") or {}).get("item_price") or 0)
        )
        return Confirmation(status=status, total_amount=amount, receipt_url=None)

    def read_notification(self, body: bytes, content_type: str) -> Notification | None:
        f = form_fields(body, content_type)
        token, ref, price = f.get("token", ""), f.get("ref_command", ""), f.get("item_price", "")
        if f.get("hmac_compute"):
            expected = hmac.new(
                self._secret.encode(), f"{price}|{ref}|{self._key}".encode(), hashlib.sha256
            ).hexdigest()
            authentic = hmac.compare_digest(expected, f["hmac_compute"].lower())
        else:
            key_hash = hashlib.sha256(self._key.encode()).hexdigest()
            secret_hash = hashlib.sha256(self._secret.encode()).hexdigest()
            authentic = hmac.compare_digest(
                key_hash, f.get("api_key_sha256", "")
            ) and hmac.compare_digest(secret_hash, f.get("api_secret_sha256", ""))
        if not authentic or not token:
            return None
        event = f.get("type_event", "")
        status = {"sale_complete": "completed", "sale_canceled": "cancelled"}.get(event)
        if status is None:
            return None  # remboursement, transfert… : pas géré ici
        try:
            amount = int(float(price))
        except ValueError:
            return None
        # Mode test : PayTech ne débite que 100 à 150 F, quel que soit le prix (documentation).
        # Le montant n'est donc contrôlé qu'en production.
        return Notification(
            token=token, status=status, amount=amount if self._env == "prod" else None
        )


class PayDunyaProvider:
    name = "paydunya"

    def __init__(self, settings: Settings) -> None:
        assert settings.paydunya_enabled
        self._master = settings.paydunya_master_key or ""
        self._headers = {
            "Content-Type": "application/json",
            "PAYDUNYA-MASTER-KEY": self._master,
            "PAYDUNYA-PRIVATE-KEY": settings.paydunya_private_key or "",
            "PAYDUNYA-TOKEN": settings.paydunya_token or "",
        }
        api = "api" if settings.paydunya_mode == "live" else "sandbox-api"
        self._base = f"https://app.paydunya.com/{api}/v1"

    async def _call(
        self, method: str, path: str, body: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        try:
            async with httpx.AsyncClient(timeout=20) as client:
                r = await client.request(
                    method, f"{self._base}{path}", json=body, headers=self._headers
                )
            data: dict[str, Any] = r.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise PaymentProviderError(type(exc).__name__) from exc
        if data.get("response_code") != "00":
            # Jamais les clés dans les journaux : seulement le code et le texte renvoyés.
            logger.warning(
                "paydunya_refus",
                extra={
                    "code": data.get("response_code"),
                    "text": str(data.get("response_text"))[:120],
                },
            )
            raise PaymentProviderError(str(data.get("response_text"))[:120])
        return data

    async def create_checkout(
        self,
        *,
        amount: int,
        description: str,
        items: list[dict[str, Any]],
        custom_data: dict[str, str],
        reference: str,
        phone: str | None,
        return_url: str,
        cancel_url: str,
        callback_url: str,
    ) -> Checkout:
        invoice: dict[str, Any] = {
            "total_amount": amount,
            "description": description[:200],
            "items": {f"item_{i}": item for i, item in enumerate(items)},
        }
        if phone:
            # PayDunya pré-remplit le numéro au format local (ex. 771111111).
            invoice["customer"] = {"phone": phone.removeprefix("+221").replace(" ", "")}
        data = await self._call(
            "POST",
            "/checkout-invoice/create",
            {
                "invoice": invoice,
                "store": {"name": "Mon Commerce"},
                "custom_data": custom_data,
                "actions": {
                    "return_url": return_url,
                    "cancel_url": cancel_url,
                    "callback_url": callback_url,
                },
            },
        )
        return Checkout(token=str(data["token"]), url=str(data["response_text"]))

    async def confirm(self, token: str) -> Confirmation:
        data = await self._call("GET", f"/checkout-invoice/confirm/{token}")
        invoice = data.get("invoice") or {}
        return Confirmation(
            status=str(data.get("status", "pending")).lower(),
            total_amount=int(float(invoice.get("total_amount") or 0)),
            receipt_url=data.get("receipt_url"),
        )

    def verify_hash(self, received: str) -> bool:
        expected = hashlib.sha512(self._master.encode()).hexdigest()
        return hmac.compare_digest(expected, received.strip().lower())

    def read_notification(self, body: bytes, content_type: str) -> Notification | None:
        f = form_fields(body, content_type)
        if not self.verify_hash(f.get("hash", "")) or not f.get("invoice.token"):
            return None
        return Notification(token=f["invoice.token"])  # l'état sera redemandé à PayDunya


_override: PaymentProvider | None = None


def get_payment_provider() -> PaymentProvider | None:
    """Prestataire configuré, ou None si les clés manquent (paiement en ligne désactivé)."""
    if _override is not None:
        return _override
    settings = get_settings()
    if settings.paytech_enabled:
        return PayTechProvider(settings)
    if settings.paydunya_enabled:
        return PayDunyaProvider(settings)
    return None


def use_provider(provider: PaymentProvider | None) -> None:
    """Tests : remplace le prestataire."""
    global _override
    _override = provider
