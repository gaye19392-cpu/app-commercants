"""Application FastAPI."""

from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.staticfiles import StaticFiles

from app.api import public_pages
from app.api.v1.router import api_router
from app.core.config import get_settings
from app.core.errors import install_error_handlers
from app.core.logging import configure_logging
from app.core.middleware import GzipRequestMiddleware, RequestContextMiddleware

settings = get_settings()
configure_logging(settings.log_level)

app = FastAPI(
    title="API Commerçants",
    version="0.2.0",
    description=(
        "API de l'application de gestion pour les petits commerçants du Sénégal.\n\n"
        "**Connexion** : chaque requête porte l'access token Supabase "
        "(`Authorization: Bearer …`), obtenu par connexion Google, Apple ou code SMS. "
        "Après chaque connexion, appeler `POST /api/v1/me/bootstrap`.\n\n"
        '**Erreurs** : toujours au format `{"error": {"code", "message", "details"}}`. '
        "Le `code` est stable et traduit par l'application (français / wolof)."
    ),
    docs_url="/docs" if settings.environment != "production" else None,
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
app.add_middleware(RequestContextMiddleware)

app.include_router(api_router)
app.include_router(public_pages.api)
app.include_router(public_pages.pages)
app.mount("/static", StaticFiles(directory=Path(__file__).parent / "static"), name="static")


@app.get("/health", tags=["système"], summary="État de l'API")
async def health() -> dict[str, str]:
    return {"status": "ok", "environment": settings.environment}
