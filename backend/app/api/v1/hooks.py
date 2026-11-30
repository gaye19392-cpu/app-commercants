"""Hook « Send SMS » de Supabase Auth : envoi du code de connexion par notre fournisseur.

Supabase n'envoie pas lui-même le SMS : il appelle POST /api/v1/hooks/send-sms avec le
numéro et le code, signé selon la norme Standard Webhooks (en-têtes webhook-id,
webhook-timestamp, webhook-signature ; secret « v1,whsec_<base64> »). L'API vérifie la
signature puis envoie le SMS avec SMS_PROVIDER (Orange en production).

Réponse attendue par Supabase : 200 avec {} si le SMS est parti, sinon
{"error": {"http_code": …, "message": …}}.
"""

import base64
import binascii
import hashlib
import hmac
import json
import logging
import time
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse

from app.core.config import Settings, get_settings
from app.services.sms import SmsError, SmsProvider, get_sms_provider

logger = logging.getLogger("app.sms")
router = APIRouter(prefix="/hooks", include_in_schema=False)

# Écart maximal accepté entre l'horloge de Supabase et la nôtre (rejeu d'une vieille requête).
TOLERANCE_SECONDS = 5 * 60


def otp_text(code: str) -> str:
    """Texte du SMS : court (1 SMS, caractères GSM) et rappelle de ne pas partager le code."""
    return f"Votre code Mon Commerce : {code}. Ne le donnez à personne."


def _secret_bytes(secret: str) -> bytes:
    raw = secret.strip()
    for prefix in ("v1,", "whsec_"):
        if raw.startswith(prefix):
            raw = raw[len(prefix) :]
    return base64.b64decode(raw)


def verify_signature(
    secret: str, headers: dict[str, str], body: bytes, now: float | None = None
) -> bool:
    msg_id = headers.get("webhook-id", "")
    timestamp = headers.get("webhook-timestamp", "")
    signatures = headers.get("webhook-signature", "")
    if not (msg_id and timestamp.isdigit() and signatures):
        return False
    if abs((now if now is not None else time.time()) - int(timestamp)) > TOLERANCE_SECONDS:
        return False
    try:
        key = _secret_bytes(secret)
    except (binascii.Error, ValueError):
        logger.error("sms_hook_bad_secret")
        return False
    signed = f"{msg_id}.{timestamp}.".encode() + body
    expected = base64.b64encode(hmac.new(key, signed, hashlib.sha256).digest()).decode()
    # L'en-tête peut contenir plusieurs signatures « v1,<base64> » séparées par des espaces.
    return any(
        hmac.compare_digest(sig.partition(",")[2], expected)
        for sig in signatures.split()
        if sig.startswith("v1,")
    )


def _error(http_code: int, message: str) -> JSONResponse:
    return JSONResponse(
        status_code=http_code, content={"error": {"http_code": http_code, "message": message}}
    )


def sms_provider() -> SmsProvider:
    return get_sms_provider()


@router.post("/send-sms")
async def send_sms_hook(
    request: Request,
    settings: Annotated[Settings, Depends(get_settings)],
    provider: Annotated[SmsProvider, Depends(sms_provider)],
) -> JSONResponse:
    secret = settings.supabase_sms_hook_secret
    if not secret:
        return _error(503, "Hook SMS non configuré")
    body = await request.body()
    if not verify_signature(secret, {k.lower(): v for k, v in request.headers.items()}, body):
        logger.warning("sms_hook_bad_signature")
        return _error(401, "Signature invalide")

    try:
        payload: dict[str, Any] = json.loads(body)
        phone = str(payload["user"]["phone"]).strip()
        code = str(payload["sms"]["otp"]).strip()
    except (ValueError, KeyError, TypeError):
        return _error(400, "Requête invalide")
    to = phone if phone.startswith("+") else f"+{phone}"
    if not (to[1:].isdigit() and code.isdigit()):
        return _error(400, "Requête invalide")
    if not any(to.startswith(prefix) for prefix in settings.sms_allowed_prefixes):
        logger.warning("sms_hook_country_refused", extra={"to": f"{to[:4]}…"})
        return _error(400, "Ce pays n'est pas encore pris en charge.")

    try:
        ref = await provider.send(to, otp_text(code))
    except SmsError as exc:
        logger.error("sms_hook_send_failed", extra={"to": f"{to[:6]}…{to[-2:]}", "error": str(exc)})
        return _error(502, "Le SMS n'a pas pu être envoyé. Réessayez dans un instant.")
    logger.info("sms_hook_sent", extra={"to": f"{to[:6]}…{to[-2:]}", "ref": ref})
    return JSONResponse(content={})
