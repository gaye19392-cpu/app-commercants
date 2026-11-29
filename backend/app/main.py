"""Application FastAPI."""

from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.staticfiles import StaticFiles

from app.api import legal_pages, payment_pages, public_pages
from app.api.v1.router import api_router
from app.core.config import get_settings
from app.core.errors import install_error_handlers
from app.core.logging import configure_logging
from app.core.middleware import (
    GzipRequestMiddleware,
    RequestContextMiddleware,
    SecurityHeadersMiddleware,
)

settings = get_settings()
configure_logging(settings.log_level)

app = FastAPI(
    title="API Commerçants",
    version="1.0.0",
    description=(
        "API de l'application de gestion pour les petits commerçants du Sénégal.\n\n"
        "**Connexion** : chaque requête porte l'access token Supabase "
        "(`Authorization: Bearer …`), obtenu par connexion Google, Apple ou code SMS. "
        "Après chaque connexion, appeler `POST /api/v1/me/bootstrap`.\n\n"
        '**Erreurs** : toujours au format `{"error": {"code", "message", "details"}}`. '
        "Le `code` est stable et traduit par l'application (français / wolof)."
    ),
    docs_url="/docs" if settings.environment != "production" else None,
    # En production, ni documentation ni schéma : moins d'informations pour un attaquant.
    openapi_url="/openapi.json" if settings.environment != "production" else None,
    redoc_url=None,
)

install_error_handlers(app)
# Ordre : le dernier ajouté s'exécute en premier.
app.add_middleware(GZipMiddleware, minimum_size=1024)
app.add_middleware(GzipRequestMiddleware, max_bytes=settings.max_body_bytes)
if settings.cors_origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type", "Content-Encoding", "X-Request-ID"],
    )
app.add_middleware(SecurityHeadersMiddleware, hsts=settings.environment == "production")
app.add_middleware(RequestContextMiddleware)

app.include_router(api_router)
app.include_router(public_pages.api)
app.include_router(public_pages.pages)
app.include_router(legal_pages.router)
app.include_router(payment_pages.router)
app.mount("/static", StaticFiles(directory=Path(__file__).parent / "static"), name="static")


@app.get("/health", tags=["système"], summary="État de l'API")
async def health() -> dict[str, str]:
    return {"status": "ok", "environment": settings.environment}


@app.get("/health/db", tags=["système"], summary="Connexion à la base")
async def health_db() -> dict[str, str | int | None]:
    """Aide au dépannage du déploiement : adresse de la base (jamais l'utilisateur ni le
    mot de passe) et type d'erreur de connexion éventuelle."""
    from urllib.parse import urlsplit

    from sqlalchemy import text

    from app.db.session import get_engine

    parts = urlsplit(str(settings.database_url))
    out: dict[str, str | int | None] = {
        # Le nom d'hôte n'est montré qu'hors production.
        "host": parts.hostname if settings.environment != "production" else None,
        "port": parts.port,
        "kind": "pooler" if "pooler.supabase.com" in (parts.hostname or "") else "direct",
    }
    try:
        async with get_engine().connect() as conn:
            await conn.execute(text("SELECT 1"))
        out["status"] = "ok"
    except Exception as exc:  # noqa: BLE001 - type et message de l'erreur la plus profonde
        root: BaseException = exc
        while root.__cause__ is not None:
            root = root.__cause__
        out["status"] = type(root).__name__
        # Les messages de PostgreSQL ne contiennent jamais le mot de passe ; on retire
        # malgré tout tout ce qui ressemble à une adresse de connexion.
        message = str(root).split("postgresql://")[0]
        out["message"] = message.replace(settings.database_url.unicode_string(), "")[:200]
    return out
