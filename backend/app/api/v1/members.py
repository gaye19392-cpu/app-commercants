"""Employés : le patron invite avec un code, l'employé rejoint la boutique avec ce code."""

import uuid

from fastapi import APIRouter, Depends, Response

from app.api.deps import OWNER, CurrentUser, SessionDep, get_owned_shop, get_shop_access
from app.core.config import get_settings
from app.core.rate_limit import rate_limit_user
from app.schemas.account import (
    InviteIn,
    InviteOut,
    JoinIn,
    MemberOut,
    MembersOut,
    MemberUpdate,
    ShopOut,
)
from app.services import accounts, members

router = APIRouter(
    tags=["employés"],
    dependencies=[Depends(rate_limit_user(get_settings().rate_limit_default, "default"))],
)


@router.get("/shops/{shop_id}/members", response_model=MembersOut, summary="Mes employés")
async def list_members(shop_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> MembersOut:
    shop = await get_owned_shop(shop_id, user, session)
    return await members.list_members(session, shop)


@router.post(
    "/shops/{shop_id}/invites",
    response_model=InviteOut,
    status_code=201,
    summary="Inviter un employé (code à usage unique, valable 7 jours)",
)
async def create_invite(
    shop_id: uuid.UUID, data: InviteIn, user: CurrentUser, session: SessionDep
) -> InviteOut:
    shop = await get_owned_shop(shop_id, user, session)
    out = await members.create_invite(session, shop, user, data)
    await session.commit()
    return out


@router.delete(
    "/shops/{shop_id}/invites/{invite_id}", status_code=204, summary="Annuler une invitation"
)
async def cancel_invite(
    shop_id: uuid.UUID, invite_id: uuid.UUID, user: CurrentUser, session: SessionDep
) -> Response:
    shop = await get_owned_shop(shop_id, user, session)
    await members.cancel_invite(session, shop, invite_id)
    await session.commit()
    return Response(status_code=204)


@router.patch(
    "/shops/{shop_id}/members/{user_id}", response_model=MemberOut, summary="Changer le rôle"
)
async def set_role(
    shop_id: uuid.UUID,
    user_id: uuid.UUID,
    data: MemberUpdate,
    user: CurrentUser,
    session: SessionDep,
) -> MemberOut:
    shop = await get_owned_shop(shop_id, user, session)
    out = await members.set_role(session, shop, user, user_id, data.role)
    await session.commit()
    return out


@router.delete(
    "/shops/{shop_id}/members/{user_id}",
    status_code=204,
    summary="Retirer un employé (le patron), ou quitter la boutique (l'employé)",
)
async def remove_member(
    shop_id: uuid.UUID, user_id: uuid.UUID, user: CurrentUser, session: SessionDep
) -> Response:
    # Quitter reste possible même si l'abonnement du patron est arrêté.
    shop, role = await get_shop_access(shop_id, user, session, premium=False)
    if role != OWNER and user_id != user.id:
        shop = await get_owned_shop(shop_id, user, session)  # 404 : seul le patron retire
    await members.remove(session, shop, user, user_id)
    await session.commit()
    return Response(status_code=204)


@router.post(
    "/invites/join",
    response_model=ShopOut,
    summary="Rejoindre une boutique avec le code donné par le patron",
    dependencies=[Depends(rate_limit_user("10/minute", "join"))],
)
async def join(data: JoinIn, user: CurrentUser, session: SessionDep) -> ShopOut:
    shop = await members.join(session, user, data.code)
    out = (await accounts.shops_out(session, [shop], user))[0]
    await session.commit()
    return out
