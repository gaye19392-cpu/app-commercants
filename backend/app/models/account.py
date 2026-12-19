"""Comptes, boutiques, appareils, abonnements, journal d'audit."""

import uuid
from datetime import datetime
from typing import Any

from geoalchemy2 import Geography
from sqlalchemy import (
    ARRAY,
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import INET, JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, new_uuid
from app.models.enums import (
    ActivityType,
    Language,
    MainDifficulty,
    MemberRole,
    SubscriptionPlan,
    UsageMode,
    check_in,
)


class User(TimestampMixin, Base):
    """Profil applicatif. L'identité (Google, Apple, téléphone) est gérée par Supabase Auth.

    auth_user_id = auth.users.id (claim `sub` du JWT). Pas de clé étrangère vers le schéma
    `auth`, qui appartient à Supabase : la suppression est orchestrée par DELETE /me.
    """

    __tablename__ = "users"
    __table_args__ = (
        check_in("language", Language),
        check_in("usage_mode", UsageMode),
        check_in("main_difficulty", MainDifficulty),  # NULL accepté (CHECK sur NULL = vrai)
        CheckConstraint("phone IS NULL OR phone ~ '^\\+[0-9]{8,15}$'", name="phone_e164"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_uuid)
    auth_user_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), unique=True, nullable=False)
    phone: Mapped[str | None] = mapped_column(String(16), unique=True)
    email: Mapped[str | None] = mapped_column(String(320))
    full_name: Mapped[str | None] = mapped_column(String(120))
    avatar_url: Mapped[str | None] = mapped_column(Text)
    auth_providers: Mapped[list[str]] = mapped_column(
        ARRAY(String(16)), nullable=False, server_default=text("'{}'")
    )
    language: Mapped[str] = mapped_column(
        String(4), nullable=False, server_default=Language.FR.value
    )
    usage_mode: Mapped[str] = mapped_column(
        String(8), nullable=False, server_default=UsageMode.ICONS.value
    )
    main_difficulty: Mapped[str | None] = mapped_column(String(16))
    consent_version: Mapped[str | None] = mapped_column(String(16))
    consent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Shop(TimestampMixin, Base):
    """Boutique. Racine de toutes les données synchronisées (shop_id)."""

    __tablename__ = "shops"
    __table_args__ = (
        check_in("activity_type", ActivityType),
        CheckConstraint("employees_count >= 0", name="employees_count_positive"),
        CheckConstraint("(loyalty_every IS NULL) = (loyalty_reward IS NULL)", name="loyalty_pair"),
        CheckConstraint(
            "loyalty_every IS NULL OR (loyalty_every BETWEEN 2 AND 100 AND loyalty_reward > 0)",
            name="loyalty_valid",
        ),
        CheckConstraint("loyalty_min_amount >= 0", name="loyalty_min_positive"),
        Index("ix_shops_location", "location", postgresql_using="gist"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    owner_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    activity_type: Mapped[str] = mapped_column(String(16), nullable=False)
    zone: Mapped[str | None] = mapped_column(String(80))  # quartier
    city: Mapped[str | None] = mapped_column(String(80))
    # Position approximative (arrondie à ~500 m avant enregistrement) pour l'annuaire.
    location: Mapped[Any | None] = mapped_column(
        Geography(geometry_type="POINT", srid=4326, spatial_index=False)
    )
    employees_count: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    is_public: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    slug: Mapped[str | None] = mapped_column(String(64), unique=True)
    currency: Mapped[str] = mapped_column(String(3), nullable=False, server_default="XOF")
    phone: Mapped[str | None] = mapped_column(String(16))  # affiché sur les reçus
    # Profil affiché en en-tête des reçus et des rapports imprimés.
    address: Mapped[str | None] = mapped_column(String(160))
    email: Mapped[str | None] = mapped_column(String(120))
    ninea: Mapped[str | None] = mapped_column(String(20))  # identifiant fiscal (Sénégal)
    rccm: Mapped[str | None] = mapped_column(String(40))  # registre du commerce
    # Logo réduit (≈ 256 px, JPEG) en data URI : ≤ 60 Ko, synchronisé sans stockage de fichiers.
    logo: Mapped[str | None] = mapped_column(Text)
    # Plafond de crédit des employés (F) : au-dessus, le patron est prévenu ; bloqué sur le
    # téléphone de l'employé si `credit_limit_block`. NULL = pas de plafond.
    credit_limit: Mapped[int | None] = mapped_column(BigInteger)
    credit_limit_block: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    # Fidélité : après `loyalty_every` achats d'au moins `loyalty_min_amount` F, le client a
    # droit à `loyalty_reward` F de remise. NULL = pas de carte de fidélité.
    loyalty_every: Mapped[int | None] = mapped_column(Integer)
    loyalty_reward: Mapped[int | None] = mapped_column(BigInteger)
    loyalty_min_amount: Mapped[int] = mapped_column(
        BigInteger, nullable=False, server_default=text("0")
    )
    # Commandes en ligne : les clients commandent depuis la page publique (si elle est visible).
    accepts_orders: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    version: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ShopMember(TimestampMixin, Base):
    """Employé d'une boutique : un compte à part (sa connexion, son téléphone), avec un rôle."""

    __tablename__ = "shop_members"
    __table_args__ = (
        UniqueConstraint("shop_id", "user_id"),
        check_in("role", MemberRole),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_uuid)
    shop_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("shops.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    role: Mapped[str] = mapped_column(String(8), nullable=False)
    # Nom donné par le patron à l'invitation (« Awa ») : affiché dans la liste des employés.
    name: Mapped[str] = mapped_column(String(80), nullable=False)


class ShopInvite(TimestampMixin, Base):
    """Invitation d'un employé : un code court à usage unique, valable quelques jours."""

    __tablename__ = "shop_invites"
    __table_args__ = (check_in("role", MemberRole),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_uuid)
    shop_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("shops.id", ondelete="CASCADE"), nullable=False, index=True
    )
    code: Mapped[str] = mapped_column(String(8), nullable=False, unique=True)
    role: Mapped[str] = mapped_column(String(8), nullable=False)
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    created_by: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    used_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )


class Device(TimestampMixin, Base):
    __tablename__ = "devices"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)  # généré par le téléphone
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    platform: Mapped[str] = mapped_column(String(8), nullable=False)  # android | ios
    app_version: Mapped[str | None] = mapped_column(String(16))
    push_token: Mapped[str | None] = mapped_column(Text)
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_pull_cursor: Mapped[int] = mapped_column(
        BigInteger, nullable=False, server_default=text("0")
    )


class Subscription(TimestampMixin, Base):
    __tablename__ = "subscriptions"
    __table_args__ = (check_in("plan", SubscriptionPlan),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_uuid)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    plan: Mapped[str] = mapped_column(String(8), nullable=False, server_default="free")
    status: Mapped[str] = mapped_column(
        String(16), nullable=False
    )  # trialing|active|expired|canceled
    provider: Mapped[str | None] = mapped_column(String(16))  # wave | orange_money
    provider_ref: Mapped[str | None] = mapped_column(String(128))
    current_period_end: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Notification(TimestampMixin, Base):
    __tablename__ = "notifications"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_uuid)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    type: Mapped[str] = mapped_column(String(32), nullable=False)
    payload: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, server_default="{}")
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AuditLog(Base):
    """Journal des actions sensibles : connexion, liaison de compte, export, suppression."""

    __tablename__ = "audit_log"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    user_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), index=True)
    action: Mapped[str] = mapped_column(String(48), nullable=False)
    details: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False, server_default="{}")
    ip: Mapped[str | None] = mapped_column(INET)
    device_id: Mapped[str | None] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )


class SyncBatch(Base):
    """Idempotence de POST /sync/push : un lot déjà reçu n'est jamais appliqué deux fois."""

    __tablename__ = "sync_batches"

    batch_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    shop_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("shops.id", ondelete="CASCADE"), nullable=False, index=True
    )
    device_id: Mapped[str] = mapped_column(String(64), nullable=False)
    result: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    received_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )
