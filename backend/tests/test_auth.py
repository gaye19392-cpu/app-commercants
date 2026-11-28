"""Vérification des jetons Supabase et création du profil."""

import uuid

import httpx
import pytest
from cryptography.hazmat.primitives.asymmetric import ec

from tests.conftest import make_token


async def _bootstrap(anon_client: httpx.AsyncClient, token: str) -> httpx.Response:
    return await anon_client.post(
        "/api/v1/me/bootstrap", headers={"Authorization": f"Bearer {token}"}
    )


async def test_no_token_is_rejected(anon_client: httpx.AsyncClient) -> None:
    r = await anon_client.get("/api/v1/me")
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "unauthorized"


@pytest.mark.parametrize(
    ("token_kwargs", "code"),
    [
        ({"expires_in": -120}, "token_expired"),
        ({"aud": "anon"}, "invalid_token"),
        ({"iss": "https://autre-projet.supabase.co/auth/v1"}, "invalid_token"),
        ({"key": ec.generate_private_key(ec.SECP256R1())}, "invalid_token"),
        ({"role": "service_role"}, "invalid_token"),
    ],
    ids=["expiré", "mauvaise-audience", "autre-projet", "mauvaise-clé", "rôle-service"],
)
async def test_invalid_tokens_are_rejected(
    anon_client: httpx.AsyncClient, token_kwargs: dict[str, object], code: str
) -> None:
    r = await _bootstrap(anon_client, make_token(**token_kwargs))  # type: ignore[arg-type]
    assert r.status_code == 401
    assert r.json()["error"]["code"] == code


async def test_hs256_token_refused_when_project_uses_asymmetric_keys(
    anon_client: httpx.AsyncClient,
) -> None:
    token = make_token(key="un-secret-quelconque-assez-long-pour-hs256", algorithm="HS256")
    r = await _bootstrap(anon_client, token)
    assert r.status_code == 401


async def test_first_sign_in_creates_profile_then_is_idempotent(
    anon_client: httpx.AsyncClient,
) -> None:
    sub = uuid.uuid4()
    first = await _bootstrap(anon_client, make_token(sub))
    assert first.status_code == 201
    body = first.json()
    assert body["created"] is True
    assert body["user"]["full_name"] == "Moussa Diop"
    assert body["user"]["auth_providers"] == ["google"]
    assert body["user"]["language"] == "fr" and body["user"]["usage_mode"] == "icons"
    assert body["user"]["consent_required"] is True
    assert body["shops"] == []

    again = await _bootstrap(anon_client, make_token(sub))
    assert again.status_code == 200
    assert again.json()["created"] is False
    assert again.json()["user"]["id"] == body["user"]["id"]


async def test_phone_sign_in_normalizes_number_and_links_providers(
    anon_client: httpx.AsyncClient,
) -> None:
    sub = uuid.uuid4()
    phone_token = make_token(
        sub,
        phone="221771234567",
        email=None,
        app_metadata={"provider": "phone", "providers": ["phone"]},
        user_metadata={},
    )
    r = await _bootstrap(anon_client, phone_token)
    assert r.json()["user"]["phone"] == "+221771234567"
    assert r.json()["user"]["auth_providers"] == ["phone"]

    # Plus tard, le commerçant lie aussi son compte Google.
    linked = make_token(sub, app_metadata={"provider": "google", "providers": ["phone", "google"]})
    r = await _bootstrap(anon_client, linked)
    assert r.json()["user"]["auth_providers"] == ["google", "phone"]
    assert r.json()["user"]["phone"] == "+221771234567"


async def test_routes_require_bootstrap_first(anon_client: httpx.AsyncClient) -> None:
    r = await anon_client.get("/api/v1/me", headers={"Authorization": f"Bearer {make_token()}"})
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "profile_missing"
