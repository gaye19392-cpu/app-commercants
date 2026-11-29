"""Paiements en ligne (Wave, Orange Money, Free Money, carte) par un prestataire
(PayDunya). Une ligne par tentative de paiement ; l'état fait foi seulement après
vérification auprès du prestataire."""

import uuid
from datetime import datetime

from sqlalchemy import BigInteger, CheckConstraint, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin


class OnlinePayment(TimestampMixin, Base):
    __tablename__ = "online_payments"
    __table_args__ = (
        CheckConstraint("kind IN ('order', 'subscription')", name="kind_valid"),
        CheckConstraint(
            "status IN ('pending', 'completed', 'cancelled', 'failed')", name="status_valid"
        ),
        CheckConstraint("amount > 0", name="amount_positive"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    kind: Mapped[str] = mapped_column(String(12), nullable=False)
    order_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("orders.id", ondelete="CASCADE"), index=True
    )
    months: Mapped[int | None] = mapped_column(Integer)  # abonnement : 1 ou 12
    amount: Mapped[int] = mapped_column(BigInteger, nullable=False)
    provider: Mapped[str] = mapped_column(String(16), nullable=False)
    provider_token: Mapped[str | None] = mapped_column(String(64), unique=True)
    checkout_url: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(10), nullable=False, server_default="pending")
    receipt_url: Mapped[str | None] = mapped_column(Text)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
