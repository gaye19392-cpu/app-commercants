"""Notifications push (service d'Expo : un seul envoi pour Android et iPhone).

Les services mettent une notification en file avec `queue(session, …)`. Elle ne part que
si la transaction est validée (événement after_commit), en tâche de fond après la
requête : un échec d'envoi ne bloque jamais l'action du commerçant. Les jetons refusés
par Expo (application désinstallée) sont effacés.
"""

import asyncio
import logging
import uuid
from dataclasses import dataclass, field
from typing import Any, Protocol

import httpx
from sqlalchemy import event, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session

from app.models import Device

logger = logging.getLogger("app.push")

EXPO_URL = "https://exp.host/--/api/v2/push/send"


@dataclass(frozen=True)
class PushMessage:
    title: str
    body: str
    data: dict[str, Any] = field(default_factory=dict)


class PushSender(Protocol):
    async def send(self, tokens: list[str], message: PushMessage) -> list[str]:
        """Envoie et renvoie les jetons à oublier (appareil plus enregistré)."""
        ...


class ExpoPushSender:
    async def send(self, tokens: list[str], message: PushMessage) -> list[str]:
        payload = [
            {
                "to": token,
                "title": message.title,
                "body": message.body[:180],
                "data": message.data,
                "sound": "default",
                "priority": "high",
                "channelId": "default",
            }
            for token in tokens
        ]
        try:
            async with httpx.AsyncClient(timeout=10) as client:
                r = await client.post(
                    EXPO_URL, json=payload, headers={"Accept": "application/json"}
                )
            tickets = r.json().get("data") or []
        except (httpx.HTTPError, ValueError) as exc:
            logger.warning("push_echec", extra={"error": type(exc).__name__})
            return []
        invalid = []
        for token, ticket in zip(tokens, tickets, strict=False):
            if ticket.get("status") == "error":
                error = (ticket.get("details") or {}).get("error")
                if error == "DeviceNotRegistered":
                    invalid.append(token)
                else:
                    logger.warning("push_refus", extra={"error": error})
        return invalid


_sender: PushSender = ExpoPushSender()
_tasks: set[asyncio.Task[None]] = set()


def use_sender(sender: PushSender) -> None:
    """Tests : remplace l'envoi."""
    global _sender
    _sender = sender


def queue(session: AsyncSession, user_id: uuid.UUID, message: PushMessage) -> None:
    session.sync_session.info.setdefault("push_pending", []).append((user_id, message))


@event.listens_for(Session, "after_commit")
def _committed(session: Session) -> None:
    pending = session.info.pop("push_pending", [])
    if pending:
        session.info.setdefault("push_ready", []).extend(pending)


@event.listens_for(Session, "after_rollback")
def _rolled_back(session: Session) -> None:
    session.info.pop("push_pending", None)


async def _deliver(items: list[tuple[uuid.UUID, PushMessage]]) -> None:
    from app.db.session import get_sessionmaker

    try:
        async with get_sessionmaker()() as session:
            for user_id, message in items:
                rows = await session.scalars(
                    select(Device.push_token).where(
                        Device.user_id == user_id, Device.push_token.is_not(None)
                    )
                )
                tokens = [t for t in rows if t]
                if not tokens:
                    continue
                invalid = await _sender.send(tokens, message)
                if invalid:
                    await session.execute(
                        update(Device).where(Device.push_token.in_(invalid)).values(push_token=None)
                    )
            await session.commit()
    except Exception:  # noqa: BLE001 - une notification ne doit jamais faire échouer l'appli
        logger.exception("push_erreur")


def flush(session: AsyncSession) -> None:
    """Lance l'envoi des notifications validées (appelé à la fermeture de la session)."""
    ready = session.sync_session.info.pop("push_ready", [])
    if ready:
        task = asyncio.get_running_loop().create_task(_deliver(ready))
        _tasks.add(task)
        task.add_done_callback(_tasks.discard)


async def wait_idle() -> None:
    """Tests : attend la fin des envois en cours."""
    while _tasks:
        await asyncio.gather(*list(_tasks))
