"""Rappels de dettes et passage automatique « en retard » (tâches du worker).

Règles :
- une dette non soldée dont l'échéance est dépassée passe « en retard » chaque nuit ;
- rappel SMS automatique seulement si le client a donné son consentement et a un numéro,
  au plus un tous les `reminder_interval_days` jours par dette ;
- un SMS demandé depuis le téléphone hors ligne part dès qu'il arrive au serveur ;
- sans consentement, le rappel est marqué « skipped_no_consent » et rien n'est envoyé.
Chaque mise à jour passe par le verrou de la boutique (cohérence de la synchronisation).
"""

import logging
import uuid
from datetime import date, datetime, timedelta

from sqlalchemy import and_, exists, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Customer, Debt, Reminder, Shop
from app.services import subscriptions
from app.services.sms import SmsError, SmsProvider
from app.services.sync import _lock_shop

logger = logging.getLogger("app.reminders")


def reminder_text(customer_name: str, shop_name: str, remaining: int) -> str:
    amount = f"{remaining:,}".replace(",", " ")
    return (
        f"Bonjour {customer_name}, c'est {shop_name}. Petit rappel : il reste {amount} F "
        "à payer. Merci et bonne journée !"
    )


async def _shops_with(session: AsyncSession, condition: object) -> list[uuid.UUID]:
    rows = await session.execute(select(Debt.shop_id).where(condition).distinct())  # type: ignore[arg-type]
    return [r[0] for r in rows]


async def refresh_late_debts(session: AsyncSession, today: date) -> int:
    """Dettes dont l'échéance est passée → « late ». Renvoie le nombre de dettes modifiées."""
    overdue = and_(
        Debt.status.in_(("open", "partial")),
        Debt.due_date < today,
        Debt.deleted_at.is_(None),
        Debt.amount_remaining > 0,
    )
    total = 0
    for shop_id in await _shops_with(session, overdue):
        await _lock_shop(session, shop_id, shared=False)
        result = await session.execute(
            update(Debt).where(overdue, Debt.shop_id == shop_id).values(status="late")
        )
        total += result.rowcount or 0  # type: ignore[attr-defined]
        await session.commit()
    return total


async def schedule_auto_reminders(session: AsyncSession, now: datetime, interval_days: int) -> int:
    """Crée un rappel SMS « pending » pour chaque dette en retard qui peut en recevoir un."""
    already_pending = exists().where(
        Reminder.debt_id == Debt.id, Reminder.status == "pending", Reminder.channel == "sms"
    )
    candidates = and_(
        Debt.status == "late",
        Debt.deleted_at.is_(None),
        or_(
            Debt.last_reminder_at.is_(None),
            Debt.last_reminder_at < now - timedelta(days=interval_days),
        ),
        ~already_pending,
    )
    created = 0
    for shop_id in await _shops_with(session, candidates):
        if not await subscriptions.shop_is_premium(session, shop_id):
            continue  # rappels SMS automatiques : formule premium
        await _lock_shop(session, shop_id, shared=False)
        rows = await session.execute(
            select(Debt.id)
            .join(Customer, Customer.id == Debt.customer_id)
            .where(
                candidates,
                Debt.shop_id == shop_id,
                Customer.sms_consent.is_(True),
                Customer.phone.is_not(None),
                Customer.deleted_at.is_(None),
            )
        )
        for (debt_id,) in rows:
            session.add(
                Reminder(
                    id=uuid.uuid4(),
                    shop_id=shop_id,
                    debt_id=debt_id,
                    channel="sms",
                    status="pending",
                    device_id="server",
                )
            )
            created += 1
        await session.commit()
    return created


async def send_pending_sms(
    session: AsyncSession, provider: SmsProvider, now: datetime, limit: int = 100
) -> dict[str, int]:
    """Envoie les rappels SMS en attente (créés par le serveur ou par un téléphone)."""
    rows = (
        await session.execute(
            select(Reminder, Debt, Customer, Shop.name)
            .join(Debt, Debt.id == Reminder.debt_id)
            .join(Customer, Customer.id == Debt.customer_id)
            .join(Shop, Shop.id == Reminder.shop_id)
            .where(Reminder.channel == "sms", Reminder.status == "pending")
            .order_by(Reminder.created_at)
            .limit(limit)
        )
    ).all()
    stats = {"sent": 0, "failed": 0, "skipped": 0}
    for reminder, debt, customer, shop_name in rows:
        if not customer.sms_consent or not customer.phone or customer.deleted_at is not None:
            status, ref, key = "skipped_no_consent", None, "skipped"
        elif debt.amount_remaining <= 0 or debt.deleted_at is not None:
            status, ref, key = "skipped_no_consent", None, "skipped"  # rien à rappeler
        else:
            try:
                ref = await provider.send(
                    customer.phone, reminder_text(customer.name, shop_name, debt.amount_remaining)
                )
                status, key = "sent", "sent"
            except (SmsError, OSError) as exc:
                logger.warning(
                    "sms_failed", extra={"reminder_id": str(reminder.id), "error": str(exc)}
                )
                status, ref, key = "failed", None, "failed"
        await _lock_shop(session, reminder.shop_id, shared=False)
        await session.execute(
            update(Reminder)
            .where(Reminder.id == reminder.id)
            .values(status=status, provider_ref=ref, sent_at=now if status == "sent" else None)
        )
        if status == "sent":
            await session.execute(
                update(Debt).where(Debt.id == debt.id).values(last_reminder_at=now)
            )
        await session.commit()
        stats[key] += 1
    return stats
