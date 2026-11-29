"""Client PayDunya, « Paiement avec redirection » (API HTTP/JSON).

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
        phone: str | None,
        return_url: str,
        cancel_url: str,
        callback_url: str,
    ) -> Checkout: ...

    async def confirm(self, token: str) -> Confirmation: ...

    def verify_hash(self, received: str) -> bool: ...


class PayDunyaProvider:
    name = "paydunya"

    def __init__(self, settings: Settings) -> None:
        assert settings.payments_enabled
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


_override: PaymentProvider | None = None


def get_payment_provider() -> PaymentProvider | None:
    """Prestataire configuré, ou None si les clés manquent (paiement en ligne désactivé)."""
    if _override is not None:
        return _override
    settings = get_settings()
    return PayDunyaProvider(settings) if settings.payments_enabled else None


def use_provider(provider: PaymentProvider | None) -> None:
    """Tests : remplace le prestataire."""
    global _override
    _override = provider
