"""Configuration de l'API, lue depuis les variables d'environnement (fichier .env en local)."""

from functools import lru_cache

from pydantic import Field, PostgresDsn
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    environment: str = Field(
        default="development", description="development | staging | production"
    )

    # Base PostgreSQL Supabase.
    # API : pooler Supavisor en mode transaction (port 6543).
    # Alembic : connexion directe ou pooler en mode session (port 5432).
    database_url: PostgresDsn
    migrations_database_url: PostgresDsn | None = None

    # Supabase Auth : les JWT sont vérifiés avec les clés publiques (JWKS) du projet.
    supabase_url: str
    supabase_jwks_url: str | None = None
    supabase_jwt_audience: str = "authenticated"
    # Clé service_role : UNIQUEMENT côté serveur (suppression de compte, URL signées du Storage).
    supabase_service_role_key: str | None = None

    redis_url: str = "redis://localhost:6379/0"
    cors_origins: list[str] = []
    timezone: str = "Africa/Dakar"

    @property
    def jwks_url(self) -> str:
        return self.supabase_jwks_url or f"{self.supabase_url}/auth/v1/.well-known/jwks.json"

    @property
    def jwt_issuer(self) -> str:
        return f"{self.supabase_url}/auth/v1"

    @property
    def alembic_url(self) -> str:
        return str(self.migrations_database_url or self.database_url)


@lru_cache
def get_settings() -> Settings:
    return Settings()
