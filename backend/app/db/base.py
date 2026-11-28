"""Base déclarative SQLAlchemy et colonnes communes aux tables synchronisées."""

import uuid
from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Integer, MetaData, String, func, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, declared_attr, mapped_column

# Convention de nommage : des noms de contraintes stables pour Alembic.
NAMING_CONVENTION = {
    "ix": "ix_%(table_name)s_%(column_0_N_name)s",
    "uq": "uq_%(table_name)s_%(column_0_N_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}

# Séquence globale qui ordonne tous les changements pour GET /sync/pull?cursor=
SYNC_SEQUENCE = "sync_seq"


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=NAMING_CONVENTION)


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class SyncMixin(TimestampMixin):
    """Colonnes communes à toutes les tables synchronisées avec le téléphone.

    - id : UUID généré sur le téléphone (écriture hors ligne possible).
    - deleted_at : suppression logique, propagée aux autres appareils.
    - version : incrémentée à chaque modification (détection de conflits).
    - device_id : appareil auteur de la dernière modification.
    - server_seq : position dans le flux de synchronisation, attribuée par le serveur
      (séquence globale + trigger). Sert de curseur pour /sync/pull.
    """

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    version: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    device_id: Mapped[str | None] = mapped_column(String(64))
    server_seq: Mapped[int] = mapped_column(
        BigInteger, nullable=False, server_default=text(f"nextval('{SYNC_SEQUENCE}')")
    )

    @declared_attr
    def shop_id(cls) -> Mapped[uuid.UUID]:  # noqa: N805
        return mapped_column(
            UUID(as_uuid=True), ForeignKey("shops.id", ondelete="CASCADE"), nullable=False
        )


def new_uuid() -> uuid.UUID:
    return uuid.uuid4()
