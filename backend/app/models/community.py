"""Modules 7 à 11 (après le MVP) : tontine, score de confiance, achats groupés,
formations audio, badges et objectifs. Tables créées dès la Phase 0 pour que
l'architecture soit prête ; le code métier viendra dans les phases 7 et 8.
"""

import uuid
from datetime import date, datetime
from typing import Any

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, SyncMixin, TimestampMixin, new_uuid
from app.models.enums import Frequency, check_in


class Tontine(SyncMixin, Base):
    __tablename__ = "tontines"
    __table_args__ = (
        check_in("frequency", Frequency),
        CheckConstraint("contribution_amount > 0", name="amount_positive"),
        Index("ix_tontines_shop_seq", "shop_id", "server_seq"),
    )

    name: Mapped[str] = mapped_column(String(80), nullable=False)
    contribution_amount: Mapped[int] = mapped_column(BigInteger, nullable=False)
    frequency: Mapped[str] = mapped_column(String(8), nullable=False)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[str] = mapped_column(String(12), nullable=False, server_default="active")


class TontineMember(SyncMixin, Base):
    __tablename__ = "tontine_members"
    __table_args__ = (Index("ix_tontine_members_shop_seq", "shop_id", "server_seq"),)

    tontine_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("tontines.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    phone: Mapped[str | None] = mapped_column(String(16))
    turn_order: Mapped[int] = mapped_column(Integer, nullable=False)


class Contribution(SyncMixin, Base):
    __tablename__ = "contributions"
    __table_args__ = (
        UniqueConstraint("member_id", "round_no"),
        Index("ix_contributions_shop_seq", "shop_id", "server_seq"),
    )

    member_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("tontine_members.id", ondelete="CASCADE"), nullable=False
    )
    round_no: Mapped[int] = mapped_column(Integer, nullable=False)
    amount: Mapped[int] = mapped_column(BigInteger, nullable=False)
    due_date: Mapped[date] = mapped_column(Date, nullable=False)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    status: Mapped[str] = mapped_column(String(8), nullable=False, server_default="due")


class TrustScore(TimestampMixin, Base):
    """Score de confiance 0-100, calculé par le serveur. Ce n'est PAS une décision de crédit."""

    __tablename__ = "trust_scores"
    __table_args__ = (CheckConstraint("score BETWEEN 0 AND 100", name="score_range"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_uuid)
    shop_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("shops.id", ondelete="CASCADE"), nullable=False, index=True
    )
    score: Mapped[int] = mapped_column(Integer, nullable=False)
    level: Mapped[str] = mapped_column(String(16), nullable=False)
    factors: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)  # facteurs expliqués
    computed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    shared_with_consent: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )


class GroupOrder(TimestampMixin, Base):
    __tablename__ = "group_orders"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_uuid)
    organizer_shop_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("shops.id", ondelete="CASCADE"), nullable=False, index=True
    )
    product_label: Mapped[str] = mapped_column(String(80), nullable=False)
    target_price: Mapped[int] = mapped_column(BigInteger, nullable=False)
    target_qty: Mapped[int] = mapped_column(Integer, nullable=False)
    deadline: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[str] = mapped_column(String(12), nullable=False, server_default="open")


class GroupOrderParticipant(TimestampMixin, Base):
    __tablename__ = "group_order_participants"
    __table_args__ = (UniqueConstraint("group_order_id", "shop_id"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_uuid)
    group_order_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("group_orders.id", ondelete="CASCADE"), nullable=False
    )
    shop_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("shops.id", ondelete="CASCADE"), nullable=False
    )
    qty: Mapped[int] = mapped_column(Integer, nullable=False)


class Training(TimestampMixin, Base):
    __tablename__ = "trainings"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_uuid)
    title_fr: Mapped[str] = mapped_column(String(120), nullable=False)
    title_wo: Mapped[str | None] = mapped_column(String(120))
    audio_url_fr: Mapped[str | None] = mapped_column(Text)
    audio_url_wo: Mapped[str | None] = mapped_column(Text)
    duration_s: Mapped[int] = mapped_column(Integer, nullable=False)
    category: Mapped[str] = mapped_column(String(24), nullable=False)


class TrainingProgress(TimestampMixin, Base):
    __tablename__ = "training_progress"
    __table_args__ = (UniqueConstraint("user_id", "training_id"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_uuid)
    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    training_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("trainings.id", ondelete="CASCADE"), nullable=False
    )
    position_s: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Badge(Base):
    __tablename__ = "badges"

    code: Mapped[str] = mapped_column(String(32), primary_key=True)
    title_fr: Mapped[str] = mapped_column(String(80), nullable=False)
    title_wo: Mapped[str | None] = mapped_column(String(80))
    rule: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)


class ShopBadge(TimestampMixin, Base):
    __tablename__ = "shop_badges"
    __table_args__ = (UniqueConstraint("shop_id", "badge_code"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=new_uuid)
    shop_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("shops.id", ondelete="CASCADE"), nullable=False
    )
    badge_code: Mapped[str] = mapped_column(
        String(32), ForeignKey("badges.code", ondelete="CASCADE"), nullable=False
    )
    earned_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class Goal(SyncMixin, Base):
    __tablename__ = "goals"
    __table_args__ = (Index("ix_goals_shop_seq", "shop_id", "server_seq"),)

    type: Mapped[str] = mapped_column(String(24), nullable=False)  # ex. record_sales_streak
    target: Mapped[int] = mapped_column(Integer, nullable=False)
    period: Mapped[str] = mapped_column(String(8), nullable=False)  # day | week | month
    progress: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    note: Mapped[str | None] = mapped_column(Text)
