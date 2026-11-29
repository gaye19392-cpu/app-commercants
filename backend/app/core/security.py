"""Vérification des jetons (JWT) émis par Supabase Auth.

Le téléphone se connecte avec Google, Apple ou un code SMS auprès de Supabase, qui renvoie
un access token. Chaque requête à l'API porte ce jeton (Authorization: Bearer ...).
L'API vérifie : la signature (clés publiques JWKS du projet, ou secret HS256 des anciens
projets), l'émetteur (iss), l'audience (aud = authenticated) et l'expiration (exp).
"""

import logging
import re
import uuid
from dataclasses import dataclass, field
from functools import lru_cache
from typing import Any, Protocol

import anyio
import jwt
from jwt import PyJWKClient

from app.core.config import Settings, get_settings
from app.core.errors import AppError

ASYMMETRIC_ALGORITHMS = ["ES256", "RS256", "EdDSA"]

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class AuthClaims:
    """Informations utiles extraites d'un jeton Supabase valide."""

    auth_user_id: uuid.UUID
    email: str | None
    phone: str | None  # format international +221…
    providers: list[str] = field(default_factory=list)
    full_name: str | None = None
    avatar_url: str | None = None
    session_id: str | None = None


class KeyResolver(Protocol):
    async def key_for(self, token: str) -> Any: ...


class JwksKeyResolver:
    """Clés publiques du projet Supabase, mises en cache (renouvelées toutes les 10 min)."""

    def __init__(self, jwks_url: str) -> None:
        self._client = PyJWKClient(jwks_url, cache_keys=True, lifespan=600, timeout=5)

    async def key_for(self, token: str) -> Any:
        signing_key = await anyio.to_thread.run_sync(self._client.get_signing_key_from_jwt, token)
        return signing_key.key


class TokenVerifier:
    def __init__(self, settings: Settings, resolver: KeyResolver | None = None) -> None:
        self._settings = settings
        # Toujours les clés publiques : un projet récent signe en ES256 même si son ancien
        # secret HS256 (« legacy ») est aussi renseigné. Les deux sont alors acceptés.
        self._resolver = resolver or (
            JwksKeyResolver(settings.jwks_url) if settings.supabase_url else None
        )

    async def verify(self, token: str) -> AuthClaims:
        try:
            header = jwt.get_unverified_header(token)
            if header.get("alg") == "HS256":
                if not self._settings.supabase_jwt_secret:
                    raise jwt.InvalidAlgorithmError("HS256 non autorisé pour ce projet")
                key: Any = self._settings.supabase_jwt_secret
                algorithms = ["HS256"]
            else:
                if self._resolver is None:
                    raise jwt.InvalidAlgorithmError("Aucune clé publique configurée")
                key = await self._resolver.key_for(token)
                algorithms = ASYMMETRIC_ALGORITHMS
            payload = jwt.decode(
                token,
                key=key,
                algorithms=algorithms,
                audience=self._settings.supabase_jwt_audience,
                issuer=self._settings.jwt_issuer,
                options={"require": ["exp", "sub", "aud", "iss"]},
                leeway=30,
            )
        except jwt.ExpiredSignatureError as exc:
            raise AppError(401, "token_expired", "Votre session a expiré.") from exc
        except (jwt.PyJWTError, ValueError) as exc:
            # La raison (type d'erreur seulement, jamais le jeton) aide au dépannage.
            reason = type(exc).__name__
            logger.warning(
                "jeton refusé",
                extra={
                    "reason": reason,
                    "detail": str(exc)[:120],
                    "expected_issuer": self._settings.jwt_issuer,
                },
            )
            raise AppError(401, "invalid_token", "Connexion invalide.", {"reason": reason}) from exc
        return claims_from_payload(payload)


PHONE_DIGITS = re.compile(r"^\+?[0-9]{8,15}$")


def normalize_phone(raw: str | None) -> str | None:
    """Supabase renvoie le numéro sans « + » (ex. 221771234567) : on le remet au format E.164."""
    if not raw:
        return None
    compact = raw.replace(" ", "")
    if not PHONE_DIGITS.match(compact):
        return None
    return compact if compact.startswith("+") else f"+{compact}"


def claims_from_payload(payload: dict[str, Any]) -> AuthClaims:
    try:
        auth_user_id = uuid.UUID(str(payload["sub"]))
    except ValueError as exc:
        raise AppError(401, "invalid_token", "Connexion invalide.") from exc
    if payload.get("role") not in (None, "authenticated"):
        raise AppError(401, "invalid_token", "Connexion invalide.")

    app_meta: dict[str, Any] = payload.get("app_metadata") or {}
    user_meta: dict[str, Any] = payload.get("user_metadata") or {}
    providers = app_meta.get("providers") or [app_meta.get("provider")]
    known = {"google", "apple", "phone"}
    return AuthClaims(
        auth_user_id=auth_user_id,
        email=(payload.get("email") or None),
        phone=normalize_phone(payload.get("phone")),
        providers=sorted({p for p in providers if p in known}),
        full_name=user_meta.get("full_name") or user_meta.get("name"),
        avatar_url=user_meta.get("avatar_url") or user_meta.get("picture"),
        session_id=payload.get("session_id"),
    )


@lru_cache
def get_token_verifier() -> TokenVerifier:
    return TokenVerifier(get_settings())
