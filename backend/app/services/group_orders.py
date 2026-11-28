"""Achats groupés (module 9) : des commerçants s'unissent pour acheter moins cher.

- Un commerçant propose : produit, prix visé (par unité), quantité visée, date limite.
- D'autres rejoignent en indiquant leur quantité (0 = se retirer).
- État : « ouvert », « objectif atteint » (quantité réunie), « terminé » (date limite passée),
  « annulé » (par l'organisateur).
- Pour se coordonner : le nom, le quartier et le WhatsApp de l'organisateur sont montrés aux
  autres commerçants (pas les quantités de chaque participant, seulement le total).
"""

import uuid
from datetime import date, timedelta

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, not_found
from app.models import GroupOrder, GroupOrderParticipant, Shop
from app.services.public import whatsapp_link

MAX_DAYS = 60


def status_of(order: GroupOrder, joined: int, today: date) -> str:
    if order.status == "cancelled":
        return "cancelled"
    if order.deadline < today:
        return "closed"
    return "reached" if joined >= order.target_qty else "open"


async def create(
    session: AsyncSession,
    shop: Shop,
    order_id: uuid.UUID,
    label: str,
    target_price: int,
    target_qty: int,
    deadline: date,
    my_qty: int,
    today: date,
) -> GroupOrder:
    existing = await session.get(GroupOrder, order_id)
    if existing is not None:
        if existing.organizer_shop_id != shop.id:
            raise AppError(409, "id_conflict", "Identifiant déjà utilisé.")
        return existing  # renvoi après coupure : rien à refaire
    if not today <= deadline <= today + timedelta(days=MAX_DAYS):
        raise AppError(
            422,
            "invalid_deadline",
            f"La date limite doit être dans les {MAX_DAYS} prochains jours.",
        )
    order = GroupOrder(
        id=order_id,
        organizer_shop_id=shop.id,
        product_label=label.strip(),
        target_price=target_price,
        target_qty=target_qty,
        deadline=deadline,
        status="open",
    )
    session.add(order)
    await session.flush()
    if my_qty > 0:
        session.add(GroupOrderParticipant(group_order_id=order.id, shop_id=shop.id, qty=my_qty))
    return order


async def set_participation(
    session: AsyncSession, shop: Shop, order_id: uuid.UUID, qty: int, today: date
) -> None:
    order = await session.get(GroupOrder, order_id)
    if order is None:
        raise not_found("achat groupé")
    joined = await _joined(session, order_id)
    if status_of(order, joined, today) in ("closed", "cancelled"):
        raise AppError(409, "group_order_closed", "Cet achat groupé est terminé.")
    if qty == 0:
        participant = await session.scalar(
            select(GroupOrderParticipant).where(
                GroupOrderParticipant.group_order_id == order_id,
                GroupOrderParticipant.shop_id == shop.id,
            )
        )
        if participant is not None:
            await session.delete(participant)
        return
    stmt = insert(GroupOrderParticipant).values(
        id=uuid.uuid4(), group_order_id=order_id, shop_id=shop.id, qty=qty
    )
    await session.execute(
        stmt.on_conflict_do_update(
            index_elements=["group_order_id", "shop_id"], set_={"qty": stmt.excluded.qty}
        )
    )


async def cancel(session: AsyncSession, shop: Shop, order_id: uuid.UUID) -> None:
    order = await session.get(GroupOrder, order_id)
    if order is None or order.organizer_shop_id != shop.id:
        raise not_found("achat groupé")
    order.status = "cancelled"


async def _joined(session: AsyncSession, order_id: uuid.UUID) -> int:
    return int(
        await session.scalar(
            select(func.coalesce(func.sum(GroupOrderParticipant.qty), 0)).where(
                GroupOrderParticipant.group_order_id == order_id
            )
        )
        or 0
    )


async def listing(session: AsyncSession, shop: Shop, today: date) -> list[dict[str, object]]:
    """Achats groupés en cours (ou récents) + ceux auxquels la boutique participe."""
    totals = (
        select(
            GroupOrderParticipant.group_order_id.label("oid"),
            func.sum(GroupOrderParticipant.qty).label("joined"),
            func.count().label("count"),
        )
        .group_by(GroupOrderParticipant.group_order_id)
        .subquery()
    )
    mine = (
        select(
            GroupOrderParticipant.group_order_id.label("oid"),
            GroupOrderParticipant.qty.label("qty"),
        )
        .where(GroupOrderParticipant.shop_id == shop.id)
        .subquery()
    )
    rows = await session.execute(
        select(GroupOrder, Shop, totals.c.joined, totals.c.count, mine.c.qty)
        .join(Shop, Shop.id == GroupOrder.organizer_shop_id)
        .outerjoin(totals, totals.c.oid == GroupOrder.id)
        .outerjoin(mine, mine.c.oid == GroupOrder.id)
        .where(GroupOrder.deadline >= today - timedelta(days=7), Shop.deleted_at.is_(None))
        .order_by(GroupOrder.deadline, GroupOrder.created_at)
        .limit(100)
    )
    out: list[dict[str, object]] = []
    for order, organizer, joined, count, my_qty in rows:
        joined = int(joined or 0)
        status = status_of(order, joined, today)
        is_organizer = organizer.id == shop.id
        if status == "cancelled" and not (is_organizer or my_qty):
            continue
        out.append(
            {
                "id": order.id,
                "product_label": order.product_label,
                "target_price": order.target_price,
                "target_qty": order.target_qty,
                "deadline": order.deadline,
                "joined_qty": joined,
                "participants": int(count or 0),
                "status": status,
                "my_qty": int(my_qty or 0),
                "is_organizer": is_organizer,
                "organizer_name": organizer.name,
                "organizer_place": ", ".join(p for p in (organizer.zone, organizer.city) if p)
                or None,
                "organizer_whatsapp": None
                if is_organizer
                else whatsapp_link(
                    organizer.phone,
                    f"Bonjour {organizer.name}, je vous contacte pour l'achat groupé "
                    f"« {order.product_label} ».",
                ),
            }
        )
    return out
