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
    # Anciens projets Supabase (clé JWT partagée HS256). Les nouveaux projets utilisent
    # des clés asymétriques publiées dans le JWKS : laisser vide dans ce cas.
    supabase_jwt_secret: str | None = None
    # Clé service_role : UNIQUEMENT côté serveur (suppression de compte, URL signées du Storage).
    supabase_service_role_key: str | None = None

    # Limitation du débit : "memory://" en local/tests, Redis en production.
    rate_limit_storage_uri: str = "memory://"
    rate_limit_default: str = "120/minute"
    rate_limit_sync: str = "30/minute"

    # Version en vigueur de la politique de confidentialité (consentement horodaté).
    consent_version: str = "2026-11"

    # Synchronisation
    sync_push_max_changes: int = 200
    sync_pull_max_limit: int = 500
    # Taille maximale d'un corps de requête décompressé (protection contre les « zip bombs »).
    max_body_bytes: int = 5 * 1024 * 1024

    log_level: str = "INFO"

    # Adresse publique de l'API : sert aux liens des boutiques en ligne (https://…/s/<slug>).
    public_base_url: str = "http://localhost:8000"
    rate_limit_public: str = "60/minute"
    rate_limit_orders: str = "20/hour"  # pages de commande, par adresse IP

    # Rappels SMS (Phase 4). "log" : écrit le SMS dans les journaux sans l'envoyer (dév.).
    sms_provider: str = "log"  # log | twilio | orange
    twilio_account_sid: str | None = None
    twilio_auth_token: str | None = None
    twilio_messaging_service_sid: str | None = None
    # API SMS d'Orange (developer.orange.com). Clés dans Render uniquement.
    orange_client_id: str | None = None
    orange_client_secret: str | None = None
    # Adresse d'envoi du pays du contrat (Sénégal : tel:+2210000).
    orange_sms_sender: str = "tel:+2210000"
    # Nom d'expéditeur (ex. « MonCommerce ») : seulement après validation par Orange.
    orange_sms_sender_name: str | None = None

    # Hook « Send SMS » de Supabase Auth : Supabase appelle l'API pour envoyer le code de
    # connexion, et l'API l'envoie avec SMS_PROVIDER. Secret affiché par Supabase
    # (« v1,whsec_… »), dans Render uniquement.
    supabase_sms_hook_secret: str | None = None
    # Seuls ces indicatifs reçoivent un code (protection contre la fraude aux SMS
    # internationaux surtaxés).
    sms_allowed_prefixes: list[str] = ["+221"]
    # Délai minimal entre deux rappels automatiques pour la même dette.
    reminder_interval_days: int = 3

    # Abonnement (Phase 9). Paiement par Wave / Orange Money hors de l'application, puis
    # activation par l'équipe (script app.scripts.premium) tant qu'aucun prestataire de
    # paiement n'est branché.
    premium_price_month: int = 2000
    premium_price_year: int = 20000
    trial_days: int = 30
    support_whatsapp: str | None = None  # ex. +221770000000 (contact pour payer)
    support_email: str | None = None

    # Paiement en ligne. PayTech (prioritaire si ses clés sont présentes) ou PayDunya.
    # Clés dans Render uniquement. Mode test tant que le compte n'est pas activé.
    # ONLINE_PAYMENTS_ENABLED=false coupe le paiement en ligne sans effacer les clés
    # (les commandes se paient alors à la livraison).
    online_payments_enabled: bool = True
    paytech_api_key: str | None = None
    paytech_api_secret: str | None = None
    paytech_env: str = "test"  # test | prod
    paydunya_master_key: str | None = None
    paydunya_private_key: str | None = None
    paydunya_token: str | None = None
    paydunya_mode: str = "test"  # test | live

    redis_url: str = "redis://localhost:6379/0"
    cors_origins: list[str] = []
    timezone: str = "Africa/Dakar"

    @property
    def paytech_enabled(self) -> bool:
        return self.online_payments_enabled and bool(
            self.paytech_api_key and self.paytech_api_secret
        )

    @property
    def paydunya_enabled(self) -> bool:
        return self.online_payments_enabled and bool(
            self.paydunya_master_key and self.paydunya_private_key and self.paydunya_token
        )

    @property
    def payments_enabled(self) -> bool:
        return self.paytech_enabled or self.paydunya_enabled

    @property
    def payments_mode(self) -> str:
        if self.paytech_enabled:
            return "live" if self.paytech_env == "prod" else "test"
        return self.paydunya_mode

    @property
    def supabase_base_url(self) -> str:
        """URL du projet sans « / » final ni espace (erreurs de copier-coller fréquentes)."""
        return self.supabase_url.strip().rstrip("/")

    @property
    def jwks_url(self) -> str:
        return self.supabase_jwks_url or f"{self.supabase_base_url}/auth/v1/.well-known/jwks.json"

    @property
    def jwt_issuer(self) -> str:
        return f"{self.supabase_base_url}/auth/v1"

    @property
    def alembic_url(self) -> str:
        return str(self.migrations_database_url or self.database_url)


@lru_cache
def get_settings() -> Settings:
    return Settings()
