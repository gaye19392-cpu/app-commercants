"""Achats groupés entre commerçants (nécessite internet)."""

import uuid

from fastapi import APIRouter, Depends

from app.api.deps import MANAGERS, CurrentUser, SessionDep, get_shop_access
from app.core.config import get_settings
from app.core.rate_limit import rate_limit_user
from app.schemas.group_orders import GroupOrderCreate, GroupOrderOut, ParticipationIn
from app.services import group_orders
from app.services.debts import today_in_dakar

router = APIRouter(
    prefix="/group-orders",
    tags=["achats groupés"],
    dependencies=[Depends(rate_limit_user(get_settings().rate_limit_default, "default"))],
)


async def _list(session: SessionDep, shop_id: uuid.UUID, user: CurrentUser) -> list[GroupOrderOut]:
    shop, _ = await get_shop_access(shop_id, user, session, MANAGERS)
    return [
        GroupOrderOut.model_validate(o)
        for o in await group_orders.listing(session, shop, today_in_dakar())
    ]


@router.get("", response_model=list[GroupOrderOut], summary="Achats groupés en cours et les miens")
async def list_orders(
    shop_id: uuid.UUID, user: CurrentUser, session: SessionDep
) -> list[GroupOrderOut]:
    return await _list(session, shop_id, user)


@router.post(
    "", response_model=list[GroupOrderOut], status_code=201, summary="Proposer un achat groupé"
)
async def create_order(
    data: GroupOrderCreate, shop_id: uuid.UUID, user: CurrentUser, session: SessionDep
) -> list[GroupOrderOut]:
    shop, _ = await get_shop_access(shop_id, user, session, MANAGERS)
    await group_orders.create(
        session,
        shop,
        data.id,
        data.product_label,
        data.target_price,
        data.target_qty,
        data.deadline,
        data.my_qty,
        today_in_dakar(),
    )
    await session.commit()
    return await _list(session, shop_id, user)


@router.put(
    "/{order_id}/participation",
    response_model=list[GroupOrderOut],
    summary="Rejoindre (quantité) ou se retirer (0)",
)
async def participate(
    order_id: uuid.UUID,
    data: ParticipationIn,
    shop_id: uuid.UUID,
    user: CurrentUser,
    session: SessionDep,
) -> list[GroupOrderOut]:
    shop, _ = await get_shop_access(shop_id, user, session, MANAGERS)
    await group_orders.set_participation(session, shop, order_id, data.qty, today_in_dakar())
    await session.commit()
    return await _list(session, shop_id, user)


@router.delete(
    "/{order_id}", response_model=list[GroupOrderOut], summary="Annuler (organisateur seulement)"
)
async def cancel_order(
    order_id: uuid.UUID, shop_id: uuid.UUID, user: CurrentUser, session: SessionDep
) -> list[GroupOrderOut]:
    shop, _ = await get_shop_access(shop_id, user, session, MANAGERS)
    await group_orders.cancel(session, shop, order_id)
    await session.commit()
    return await _list(session, shop_id, user)
