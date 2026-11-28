"""Application FastAPI. Phase 0 : uniquement la route de santé (aucun module métier)."""

from fastapi import FastAPI

from app.core.config import get_settings

settings = get_settings()

app = FastAPI(
    title="API Commerçants",
    version="0.1.0",
    description="API de l'application de gestion pour les petits commerçants du Sénégal.",
)


@app.get("/health", tags=["système"])
async def health() -> dict[str, str]:
    return {"status": "ok", "environment": settings.environment}
