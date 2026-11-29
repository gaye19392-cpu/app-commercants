"""Moteur SQLAlchemy asynchrone (asyncpg) et session par requête."""

import uuid
from collections.abc import AsyncIterator
from functools import lru_cache

from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.pool import NullPool

from app.core.config import get_settings


@lru_cache
def get_engine() -> AsyncEngine:
    settings = get_settings()
    url = str(settings.database_url).replace("postgresql://", "postgresql+asyncpg://", 1)
    # Le pooler Supabase en mode transaction (port 6543) ne supporte pas les requêtes
    # préparées nommées : on désactive leur cache et on laisse le pooler gérer les connexions.
    return create_async_engine(
        url,
        poolclass=NullPool,
        connect_args={
            "statement_cache_size": 0,
            "prepared_statement_cache_size": 0,
            # Noms uniques : évite les collisions de requêtes préparées derrière le pooler.
            "prepared_statement_name_func": lambda: f"__asyncpg_{uuid.uuid4()}__",
        },
    )


@lru_cache
def get_sessionmaker() -> async_sessionmaker[AsyncSession]:
    return async_sessionmaker(get_engine(), expire_on_commit=False)


async def get_session() -> AsyncIterator[AsyncSession]:
    from app.services import push

    async with get_sessionmaker()() as session:
        try:
            yield session
        finally:
            push.flush(session)
