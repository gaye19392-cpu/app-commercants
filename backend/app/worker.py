"""Worker ARQ (Redis) : tâches planifiées du carnet de dettes.

Lancement : arq app.worker.WorkerSettings  (service « worker » de docker-compose)
Heures en UTC = heure de Dakar.
"""

from datetime import UTC, datetime
from typing import Any

from arq import cron
from arq.connections import RedisSettings

from app.core.config import get_settings
from app.core.logging import configure_logging
from app.db.session import get_sessionmaker
from app.services import reminders
from app.services.debts import today_in_dakar
from app.services.sms import get_sms_provider

settings = get_settings()
configure_logging(settings.log_level)


async def refresh_late_debts(ctx: dict[str, Any]) -> int:
    async with get_sessionmaker()() as session:
        return await reminders.refresh_late_debts(session, today_in_dakar())


async def schedule_auto_reminders(ctx: dict[str, Any]) -> int:
    async with get_sessionmaker()() as session:
        return await reminders.schedule_auto_reminders(
            session, datetime.now(UTC), settings.reminder_interval_days
        )


QUIET_BEFORE, QUIET_AFTER = 8, 21  # pas de SMS la nuit (heure de Dakar)


async def send_pending_sms(ctx: dict[str, Any]) -> dict[str, int]:
    if not QUIET_BEFORE <= datetime.now(UTC).hour < QUIET_AFTER:
        return {"sent": 0, "failed": 0, "skipped": 0}
    async with get_sessionmaker()() as session:
        return await reminders.send_pending_sms(session, get_sms_provider(), datetime.now(UTC))


class WorkerSettings:
    redis_settings = RedisSettings.from_dsn(settings.redis_url)
    functions = [refresh_late_debts, schedule_auto_reminders, send_pending_sms]
    cron_jobs = [
        # 00:05 : les dettes dont l'échéance est passée deviennent « en retard ».
        cron(refresh_late_debts, hour=0, minute=5, run_at_startup=True),
        # 09:30 : rappels automatiques (heure polie, jamais la nuit).
        cron(schedule_auto_reminders, hour=9, minute=30),
        # Toutes les minutes : envoi des SMS en attente (dont ceux demandés hors ligne).
        cron(send_pending_sms, minute=set(range(60))),
    ]
