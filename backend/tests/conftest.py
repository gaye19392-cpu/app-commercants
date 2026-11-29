"""Tests sur une vraie base PostgreSQL + PostGIS (TEST_DATABASE_URL).

La base est recréée à vide, puis toutes les migrations Alembic sont appliquées.
Les jetons Supabase sont simulés : signés avec une clé ES256 générée pour les tests.
"""

import os
import time
import uuid
from collections.abc import AsyncIterator, Callable, Iterator
from typing import Any

import httpx
import jwt
import psycopg
import pytest
from alembic.config import Config
from cryptography.hazmat.primitives.asymmetric import ec

from alembic import command

TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL")
SUPABASE_URL = "http://supabase.test"
os.environ["SUPABASE_URL"] = SUPABASE_URL  # émetteur des jetons de test
os.environ.setdefault("DATABASE_URL", TEST_DATABASE_URL or "postgresql://postgres@localhost/x")

PRIVATE_KEY = ec.generate_private_key(ec.SECP256R1())
PUBLIC_KEY = PRIVATE_KEY.public_key()


def _admin_url(url: str) -> tuple[str, str]:
    base, dbname = url.rsplit("/", 1)
    return f"{base}/postgres", dbname


@pytest.fixture(scope="session")
def database_url() -> Iterator[str]:
    if not TEST_DATABASE_URL:
        pytest.skip("TEST_DATABASE_URL non défini : tests de base de données ignorés")
    admin, dbname = _admin_url(TEST_DATABASE_URL)
    with psycopg.connect(admin, autocommit=True) as conn:
        conn.execute(f'DROP DATABASE IF EXISTS "{dbname}" WITH (FORCE)')
        conn.execute(f'CREATE DATABASE "{dbname}"')
    os.environ["DATABASE_URL"] = TEST_DATABASE_URL
    from app.core.config import get_settings

    get_settings.cache_clear()
    command.upgrade(Config("alembic.ini"), "head")
    yield TEST_DATABASE_URL


@pytest.fixture
def conn(database_url: str) -> Iterator[psycopg.Connection]:
    """Connexion dans une transaction annulée à la fin de chaque test."""
    with psycopg.connect(database_url) as connection:
        yield connection
        connection.rollback()


class StaticKeyResolver:
    async def key_for(self, token: str) -> Any:
        return PUBLIC_KEY


def make_token(
    sub: uuid.UUID | None = None,
    *,
    key: Any = PRIVATE_KEY,
    algorithm: str = "ES256",
    expires_in: int = 3600,
    **claims: Any,
) -> str:
    now = int(time.time())
    payload = {
        "sub": str(sub or uuid.uuid4()),
        "aud": "authenticated",
        "iss": f"{SUPABASE_URL}/auth/v1",
        "role": "authenticated",
        "iat": now,
        "exp": now + expires_in,
        "app_metadata": {"provider": "google", "providers": ["google"]},
        "user_metadata": {"full_name": "Moussa Diop"},
        "email": "moussa@example.com",
    } | claims
    return jwt.encode(payload, key, algorithm=algorithm, headers={"kid": "test-key"})


@pytest.fixture
async def app(database_url: str) -> AsyncIterator[Any]:
    from app.core.config import get_settings
    from app.core.security import TokenVerifier, get_token_verifier
    from app.db.session import get_engine, get_sessionmaker
    from app.main import app as fastapi_app

    get_engine.cache_clear()
    get_sessionmaker.cache_clear()
    verifier = TokenVerifier(get_settings(), resolver=StaticKeyResolver())
    fastapi_app.dependency_overrides[get_token_verifier] = lambda: verifier
    yield fastapi_app
    fastapi_app.dependency_overrides.clear()
    await get_engine().dispose()


@pytest.fixture
async def anon_client(app: Any) -> AsyncIterator[httpx.AsyncClient]:
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        yield client


@pytest.fixture
def auth_user_id() -> uuid.UUID:
    return uuid.uuid4()


@pytest.fixture
async def client(app: Any, auth_user_id: uuid.UUID) -> AsyncIterator[httpx.AsyncClient]:
    """Client connecté (nouvel utilisateur Supabase à chaque test)."""
    transport = httpx.ASGITransport(app=app)
    headers = {"Authorization": f"Bearer {make_token(auth_user_id)}"}
    async with httpx.AsyncClient(
        transport=transport, base_url="http://test/api/v1", headers=headers
    ) as c:
        yield c


ClientFactory = Callable[..., httpx.AsyncClient]


class _SilentPush:
    async def send(self, tokens: list[str], message: Any) -> list[str]:
        return []


@pytest.fixture(autouse=True)
def _no_real_push() -> Iterator[None]:
    """Aucun test n'appelle le vrai service d'Expo."""
    from app.services import push

    push.use_sender(_SilentPush())
    yield
    push.use_sender(_SilentPush())
