"""Employés d'une boutique : invitation par code, rôles, départ.

Les employés font partie de la formule premium du patron : il faut le premium pour
inviter, pour rejoindre, et pour qu'un employé travaille dans la boutique (voir
deps.get_shop_access). Si l'abonnement s'arrête, l'équipe est gardée : elle reprend
dès qu'il est renouvelé, et les ventes faites entre-temps attendent sur les téléphones.

Un employé a son propre compte (sa connexion, son PIN, son téléphone). Le patron l'invite
avec un code court à usage unique ; l'employé le tape dans l'application et la boutique
apparaît chez lui avec son rôle. Le serveur applique les droits du rôle (voir sync.py).
"""

import secrets
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, not_found
from app.models import Shop, ShopInvite, ShopMember, User
from app.schemas.account import InviteIn, InviteOut, MemberOut, MembersOut
from app.services import subscriptions
from app.services.accounts import audit

# Sans 0/O, 1/I/L : un code qui se dicte au téléphone sans erreur.
CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
CODE_LENGTH = 6
INVITE_DAYS = 7
MAX_MEMBERS = 10  # employés + invitations en attente, par boutique


def new_code() -> str:
    return "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))


def _invite_out(i: ShopInvite) -> InviteOut:
    return InviteOut(id=i.id, code=i.code, name=i.name, role=i.role, expires_at=i.expires_at)


async def _pending_invites(session: AsyncSession, shop_id: uuid.UUID) -> list[ShopInvite]:
    result = await session.scalars(
        select(ShopInvite)
        .where(
            ShopInvite.shop_id == shop_id,
            ShopInvite.used_at.is_(None),
            ShopInvite.expires_at > func.now(),
        )
        .order_by(ShopInvite.created_at)
    )
    return list(result)


async def list_members(session: AsyncSession, shop: Shop) -> MembersOut:
    rows = await session.execute(
        select(ShopMember, User.phone)
        .join(User, User.id == ShopMember.user_id)
        .where(ShopMember.shop_id == shop.id, User.deleted_at.is_(None))
        .order_by(ShopMember.created_at)
    )
    members = [
        MemberOut(
            user_id=m.user_id,
            name=m.name,
            role=m.role,
            phone=phone,
            joined_at=m.created_at,
        )
        for m, phone in rows.all()
    ]
    invites = [_invite_out(i) for i in await _pending_invites(session, shop.id)]
    return MembersOut(members=members, invites=invites, max_members=MAX_MEMBERS)


async def create_invite(
    session: AsyncSession, shop: Shop, owner: User, data: InviteIn
) -> InviteOut:
    if not (await subscriptions.plan_of(session, owner.id)).is_premium:
        raise subscriptions.premium_required("staff")
    members = await session.scalar(
        select(func.count()).select_from(ShopMember).where(ShopMember.shop_id == shop.id)
    )
    if (members or 0) + len(await _pending_invites(session, shop.id)) >= MAX_MEMBERS:
        raise AppError(
            409,
            "too_many_members",
            f"Au plus {MAX_MEMBERS} employés et invitations par boutique.",
            {"max_members": MAX_MEMBERS},
        )
    for _ in range(5):
        invite = ShopInvite(
            shop_id=shop.id,
            code=new_code(),
            role=data.role,
            name=data.name,
            created_by=owner.id,
            expires_at=datetime.now(UTC) + timedelta(days=INVITE_DAYS),
        )
        try:
            async with session.begin_nested():
                session.add(invite)
                await session.flush()
        except IntegrityError:
            continue  # code déjà pris (très rare) : on en tire un autre
        await audit(session, owner.id, "invite_created", shop_id=str(shop.id), role=data.role)
        return _invite_out(invite)
    raise AppError(503, "try_again", "Réessayez dans un instant.")


async def cancel_invite(session: AsyncSession, shop: Shop, invite_id: uuid.UUID) -> None:
    await session.execute(
        delete(ShopInvite).where(
            ShopInvite.id == invite_id, ShopInvite.shop_id == shop.id, ShopInvite.used_at.is_(None)
        )
    )


async def join(session: AsyncSession, user: User, raw_code: str) -> Shop:
    code = "".join(c for c in raw_code.upper() if c.isalnum())
    invite = await session.scalar(
        select(ShopInvite).where(ShopInvite.code == code).with_for_update()
    )
    invalid = AppError(404, "invite_invalid", "Code inconnu ou expiré. Demandez un nouveau code.")
    if invite is None or invite.used_at is not None or invite.expires_at <= datetime.now(UTC):
        raise invalid
    shop = await session.get(Shop, invite.shop_id)
    if shop is None or shop.deleted_at is not None:
        raise invalid
    already = await session.scalar(
        select(ShopMember.id).where(ShopMember.shop_id == shop.id, ShopMember.user_id == user.id)
    )
    if not await subscriptions.shop_is_premium(session, shop.id):
        raise subscriptions.premium_required("staff")
    if shop.owner_id == user.id or already is not None:
        raise AppError(409, "already_member", "Vous avez déjà accès à cette boutique.")
    session.add(ShopMember(shop_id=shop.id, user_id=user.id, role=invite.role, name=invite.name))
    invite.used_at = datetime.now(UTC)
    invite.used_by = user.id
    await session.flush()
    await audit(session, user.id, "shop_joined", shop_id=str(shop.id), role=invite.role)
    return shop


async def _member(session: AsyncSession, shop: Shop, user_id: uuid.UUID) -> ShopMember:
    member = await session.scalar(
        select(ShopMember).where(ShopMember.shop_id == shop.id, ShopMember.user_id == user_id)
    )
    if member is None:
        raise not_found("employé")
    return member


async def set_role(
    session: AsyncSession, shop: Shop, owner: User, user_id: uuid.UUID, role: str
) -> MemberOut:
    member = await _member(session, shop, user_id)
    member.role = role
    member.updated_at = datetime.now(UTC)
    await session.flush()
    await audit(
        session, owner.id, "member_role", shop_id=str(shop.id), member=str(user_id), role=role
    )
    phone = await session.scalar(select(User.phone).where(User.id == user_id))
    return MemberOut(
        user_id=member.user_id,
        name=member.name,
        role=member.role,
        phone=phone,
        joined_at=member.created_at,
    )


async def remove(session: AsyncSession, shop: Shop, actor: User, user_id: uuid.UUID) -> None:
    """Le patron retire un employé, ou l'employé quitte la boutique."""
    member = await _member(session, shop, user_id)
    await session.delete(member)
    await audit(session, actor.id, "member_removed", shop_id=str(shop.id), member=str(user_id))
