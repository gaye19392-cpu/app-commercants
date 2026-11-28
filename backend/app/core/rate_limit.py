"""Limitation du débit (fenêtre glissante) par utilisateur connecté, sinon par adresse IP.

Stockage en mémoire en local et dans les tests, dans Redis en production
(RATE_LIMIT_STORAGE_URI=redis://...), pour partager les compteurs entre instances.
"""

import time
from collections.abc import Awaitable, Callable
from functools import lru_cache

from fastapi import Depends, Request
from limits import parse
from limits.aio.strategies import MovingWindowRateLimiter
from limits.storage import storage_from_string

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.security import AuthClaims


@lru_cache
def get_limiter() -> MovingWindowRateLimiter:
    # Stockage asynchrone : "async+memory://" ou "async+redis://hôte:6379/0".
    storage_uri = get_settings().rate_limit_storage_uri
    if not storage_uri.startswith("async+"):
        storage_uri = "async+" + storage_uri
    return MovingWindowRateLimiter(storage_from_string(storage_uri))


def _ip_key(request: Request) -> str:
    # Derrière un proxy (Docker, hébergeur), lancer uvicorn avec --proxy-headers.
    return f"ip:{request.client.host if request.client else 'unknown'}"


async def _check(limit: str, scope: str, key: str) -> None:
    item = parse(limit)
    limiter = get_limiter()
    if not await limiter.hit(item, scope, key):
        stats = await limiter.get_window_stats(item, scope, key)
        retry_after = max(1, int(stats.reset_time - time.time()))
        raise AppError(
            429,
            "rate_limited",
            "Trop de demandes. Réessayez dans un instant.",
            {"retry_after": retry_after},
        )


def rate_limit_user(limit: str, scope: str) -> Callable[..., Awaitable[None]]:
    """Limite par utilisateur connecté (le jeton est vérifié avant)."""
    from app.api.deps import get_claims

    async def dependency(claims: AuthClaims = Depends(get_claims)) -> None:  # noqa: B008
        await _check(limit, scope, f"user:{claims.auth_user_id}")

    return dependency


def rate_limit_ip(limit: str, scope: str) -> Callable[[Request], Awaitable[None]]:
    """Limite par adresse IP (routes publiques)."""

    async def dependency(request: Request) -> None:
        await _check(limit, scope, _ip_key(request))

    return dependency
