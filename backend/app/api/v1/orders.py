"""Commandes en ligne reçues par la boutique (tous les membres de l'équipe les traitent)."""

import uuid
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field

from app.api.deps import CurrentUser, SessionDep, get_shop_access
from app.core.config import get_settings
from app.core.rate_limit import rate_limit_user
from app.models import ShopOrder
from app.schemas.account import StrictModel
from app.services import orders

router = APIRouter(
    tags=["commandes"],
    dependencies=[Depends(rate_limit_user(get_settings().rate_limit_default, "default"))],
)


class OrderItemOut(BaseModel):
    product_id: uuid.UUID
    name: str
    qty: int
    unit_price: int
    original_price: int | None = None


class ShopOrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    number: int
    customer_name: str
    customer_phone: str
    delivery: bool
    address: str | None
    note: str | None
    items: list[OrderItemOut]
    total: int
    status: Literal["new", "ready", "done", "cancelled"]
    sale_id: uuid.UUID | None
    created_at: datetime
    done_at: datetime | None


class OrderUpdate(StrictModel):
    status: Literal["new", "ready", "done", "cancelled"]
    sale_id: uuid.UUID | None = Field(
        default=None, description="Vente créée sur le téléphone (statut « done »)"
    )


def _out(o: ShopOrder) -> ShopOrderOut:
    return ShopOrderOut.model_validate(o)


@router.get(
    "/shops/{shop_id}/orders",
    response_model=list[ShopOrderOut],
    summary="Commandes en ligne (en cours, ou terminées avec done=true)",
)
async def list_orders(
    shop_id: uuid.UUID, user: CurrentUser, session: SessionDep, done: bool = False
) -> list[ShopOrderOut]:
    shop, _ = await get_shop_access(shop_id, user, session)
    return [_out(o) for o in await orders.list_orders(session, shop, done=done)]


@router.patch(
    "/shops/{shop_id}/orders/{order_id}",
    response_model=ShopOrderOut,
    summary="Préparée, transformée en vente, ou annulée",
)
async def update_order(
    shop_id: uuid.UUID,
    order_id: uuid.UUID,
    data: OrderUpdate,
    user: CurrentUser,
    session: SessionDep,
) -> ShopOrderOut:
    shop, _ = await get_shop_access(shop_id, user, session)
    order = await orders.update_order(session, shop, order_id, data.status, data.sale_id)
    out = _out(order)
    await session.commit()
    return out
