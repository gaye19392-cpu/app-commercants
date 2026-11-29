"""Vérification des jetons : un projet avec secret « legacy » accepte aussi ES256."""

import time
import uuid
from typing import Any

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec

from app.core.config import Settings
from app.core.errors import AppError
from app.core.security import TokenVerifier

URL = "https://exemple.supabase.co"


def _token(key: Any, algorithm: str) -> str:
    now = int(time.time())
    payload = {
        "sub": str(uuid.uuid4()),
        "aud": "authenticated",
        "iss": f"{URL}/auth/v1",
        "role": "authenticated",
        "iat": now,
        "exp": now + 600,
        "phone": "221771234567",
        "app_metadata": {"provider": "phone", "providers": ["phone"]},
    }
    return jwt.encode(payload, key, algorithm=algorithm, headers={"kid": "k1"})


class _Static:
    def __init__(self, key: Any) -> None:
        self.key = key

    async def key_for(self, token: str) -> Any:
        return self.key


def _settings(**kw: Any) -> Settings:
    return Settings(supabase_url=URL, **kw)  # type: ignore[call-arg]


async def test_es256_accepted_even_with_legacy_secret() -> None:
    private = ec.generate_private_key(ec.SECP256R1())
    verifier = TokenVerifier(
        _settings(supabase_jwt_secret="s" * 40), resolver=_Static(private.public_key())
    )
    claims = await verifier.verify(_token(private, "ES256"))
    assert claims.phone == "+221771234567"
    assert claims.providers == ["phone"]


async def test_hs256_with_secret_and_refused_without() -> None:
    secret = "s" * 40
    token = _token(secret, "HS256")
    ok = TokenVerifier(_settings(supabase_jwt_secret=secret), resolver=_Static(None))
    assert (await ok.verify(token)).providers == ["phone"]
    refused = TokenVerifier(_settings(), resolver=_Static(None))
    with pytest.raises(AppError) as err:
        await refused.verify(token)
    assert err.value.code == "invalid_token"


def test_jwks_resolver_built_when_secret_is_set() -> None:
    verifier = TokenVerifier(_settings(supabase_jwt_secret="s" * 40))
    assert verifier._resolver is not None


async def test_trailing_slash_in_url_and_reason_given() -> None:
    private = ec.generate_private_key(ec.SECP256R1())
    settings = Settings(supabase_url=f" {URL}/ ")  # type: ignore[call-arg]
    assert settings.jwt_issuer == f"{URL}/auth/v1"
    verifier = TokenVerifier(settings, resolver=_Static(private.public_key()))
    assert (await verifier.verify(_token(private, "ES256"))).providers == ["phone"]
    other = ec.generate_private_key(ec.SECP256R1())
    with pytest.raises(AppError) as err:
        await verifier.verify(_token(other, "ES256"))
    assert err.value.details == {"reason": "InvalidSignatureError"}
