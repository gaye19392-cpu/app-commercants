"""Commandes en ligne : un client commande depuis la page publique de la boutique.

Le client n'a pas de compte : il laisse son nom et son téléphone. Les prix sont recalculés
par le serveur au moment de la commande (jamais ceux envoyés par le navigateur) et figés
dans `items`. La boutique prépare la commande puis la transforme en vente sur le téléphone.
"""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin

ORDER_STATUSES = ("new", "ready", "done", "cancelled")


class ShopOrder(TimestampMixin, Base):
    __tablename__ = "shop_orders"
    __table_args__ = (
        CheckConstraint("status IN ('new', 'ready', 'done', 'cancelled')", name="status_valid"),
        CheckConstraint("total > 0", name="total_positive"),
        CheckConstraint("NOT delivery OR address IS NOT NULL", name="delivery_address"),
        UniqueConstraint("shop_id", "number"),
        Index("ix_shop_orders_shop_status", "shop_id", "status"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    shop_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("shops.id", ondelete="CASCADE"), nullable=False
    )
    # Numéro court par boutique (1, 2, 3…), donné au client.
    number: Mapped[int] = mapped_column(Integer, nullable=False)
    customer_name: Mapped[str] = mapped_column(String(60), nullable=False)
    customer_phone: Mapped[str] = mapped_column(String(16), nullable=False)
    # Livraison (avec adresse) ou retrait à la boutique.
    delivery: Mapped[bool] = mapped_column(Boolean, nullable=False)
    address: Mapped[str | None] = mapped_column(String(160))
    note: Mapped[str | None] = mapped_column(String(300))
    # [{product_id, name, qty, unit_price, original_price}], prix en F figés à la commande.
    items: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False)
    total: Mapped[int] = mapped_column(BigInteger, nullable=False)
    status: Mapped[str] = mapped_column(String(10), nullable=False, server_default="new")
    # Vente créée sur le téléphone quand la commande est transformée en vente.
    sale_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True))
    done_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
