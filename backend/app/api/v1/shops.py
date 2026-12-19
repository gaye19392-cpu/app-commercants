"""Boutiques de l'utilisateur connecté."""

import uuid

from fastapi import APIRouter, Depends, Response

from app.api.deps import CurrentUser, SessionDep, get_owned_shop, get_shop_access
from app.core.config import get_settings
from app.core.rate_limit import rate_limit_user
from app.schemas.account import ShopCreate, ShopOut, ShopUpdate
from app.services import accounts

router = APIRouter(
    prefix="/shops",
    tags=["boutiques"],
    dependencies=[Depends(rate_limit_user(get_settings().rate_limit_default, "default"))],
)


@router.get("", response_model=list[ShopOut], summary="Mes boutiques")
async def list_my_shops(user: CurrentUser, session: SessionDep) -> list[ShopOut]:
    return await accounts.shops_out(session, await accounts.list_shops(session, user), user)


@router.post(
    "",
    response_model=ShopOut,
    status_code=201,
    summary="Créer ma boutique (idempotent : l'UUID vient du téléphone)",
)
async def create_my_shop(
    data: ShopCreate, user: CurrentUser, session: SessionDep, response: Response
) -> ShopOut:
    shop, created = await accounts.create_shop(session, user, data)
    out = (await accounts.shops_out(session, [shop]))[0]
    await session.commit()
    if not created:
        response.status_code = 200
    return out


@router.get("/{shop_id}", response_model=ShopOut, summary="Une boutique")
async def get_my_shop(shop_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> ShopOut:
    shop, _ = await get_shop_access(shop_id, user, session)
    return (await accounts.shops_out(session, [shop], user))[0]


@router.patch("/{shop_id}", response_model=ShopOut, summary="Modifier ma boutique")
async def update_my_shop(
    shop_id: uuid.UUID, data: ShopUpdate, user: CurrentUser, session: SessionDep
) -> ShopOut:
    shop = await get_owned_shop(shop_id, user, session)
    await accounts.update_shop(session, shop, data)
    await session.commit()
    await session.refresh(shop)
    return (await accounts.shops_out(session, [shop]))[0]
