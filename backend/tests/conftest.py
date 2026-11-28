"""Tests sur une vraie base PostgreSQL + PostGIS (TEST_DATABASE_URL).

La base est recréée à vide, puis toutes les migrations Alembic sont appliquées.
"""

import os
from collections.abc import Iterator

import psycopg
import pytest
from alembic.config import Config

from alembic import command

TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL")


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
    os.environ.setdefault("SUPABASE_URL", "http://localhost:54321")
    from app.core.config import get_settings

    get_settings.cache_clear()
    cfg = Config("alembic.ini")
    command.upgrade(cfg, "head")
    yield TEST_DATABASE_URL


@pytest.fixture
def conn(database_url: str) -> Iterator[psycopg.Connection]:
    """Connexion dans une transaction annulée à la fin de chaque test."""
    with psycopg.connect(database_url) as connection:
        yield connection
        connection.rollback()
