"""Abonnement : formule gratuite (tout l'essentiel) et formule premium.

Le cœur de l'application reste gratuit : ventes, dépenses, dettes, stock, reçus, boutique
en ligne, tontine, score, formations. Le premium couvre ce qui coûte de l'argent à
l'exploitant ou sert aux commerces plus grands : rappels SMS automatiques, plusieurs
boutiques, employés. Essai gratuit de 30 jours, une seule fois par compte.
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppError
from app.models import Shop, Subscription, User
from app.services.accounts import audit

PREMIUM_FEATURES = ("sms_reminders", "multi_shop", "staff")
ACTIVE_STATUSES = ("trialing", "active")


@dataclass(frozen=True)
class Plan:
    plan: str  # free | premium
    status: str  # none | trialing | active | expired
    current_period_end: datetime | None
    trial_available: bool

    @property
    def is_premium(self) -> bool:
        return self.plan == "premium"


def _now() -> datetime:
    return datetime.now(UTC)


async def _latest(session: AsyncSession, user_id: uuid.UUID) -> Subscription | None:
    return await session.scalar(
        select(Subscription)
        .where(Subscription.user_id == user_id)
        .order_by(
            Subscription.current_period_end.desc().nulls_last(), Subscription.created_at.desc()
        )
        .limit(1)
    )


async def plan_of(session: AsyncSession, user_id: uuid.UUID, now: datetime | None = None) -> Plan:
    now = now or _now()
    sub = await _latest(session, user_id)
    if sub is None:
        return Plan("free", "none", None, trial_available=True)
    active = (
        sub.plan == "premium"
        and sub.status in ACTIVE_STATUSES
        and sub.current_period_end is not None
        and sub.current_period_end > now
    )
    if active:
        return Plan("premium", sub.status, sub.current_period_end, trial_available=False)
    return Plan("free", "expired", sub.current_period_end, trial_available=False)


async def shop_is_premium(session: AsyncSession, shop_id: uuid.UUID) -> bool:
    owner_id = await session.scalar(select(Shop.owner_id).where(Shop.id == shop_id))
    return owner_id is not None and (await plan_of(session, owner_id)).is_premium


def premium_required(feature: str) -> AppError:
    return AppError(
        403,
        "premium_required",
        "Cette fonction fait partie de la formule premium.",
        {"feature": feature},
    )


async def start_trial(session: AsyncSession, user: User) -> Plan:
    current = await plan_of(session, user.id)
    if not current.trial_available:
        raise AppError(409, "trial_used", "L'essai gratuit a déjà été utilisé.")
    end = _now() + timedelta(days=get_settings().trial_days)
    session.add(
        Subscription(user_id=user.id, plan="premium", status="trialing", current_period_end=end)
    )
    await audit(session, user.id, "trial_started")
    await session.flush()
    return await plan_of(session, user.id)


async def activate(
    session: AsyncSession, user: User, months: int, provider: str, reference: str
) -> Plan:
    """Activation après paiement (script de l'équipe ou, plus tard, webhook du prestataire).

    La période s'ajoute à la fin de la période en cours si elle n'est pas terminée.
    """
    if months < 1 or months > 24:
        raise ValueError("months doit être entre 1 et 24")
    current = await plan_of(session, user.id)
    start = max(_now(), current.current_period_end or _now()) if current.is_premium else _now()
    end = start + timedelta(days=30 * months)
    session.add(
        Subscription(
            user_id=user.id,
            plan="premium",
            status="active",
            provider=provider,
            provider_ref=reference[:128],
            current_period_end=end,
        )
    )
    await audit(session, user.id, "premium_activated", months=months, provider=provider)
    await session.flush()
    return await plan_of(session, user.id)
