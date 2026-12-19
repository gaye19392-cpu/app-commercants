"""Dépendances communes : session de base, utilisateur connecté, accès à une boutique."""

import uuid
from typing import Annotated

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, not_found
from app.core.security import AuthClaims, TokenVerifier, get_token_verifier
from app.db.session import get_session
from app.models import Shop, ShopMember, User

bearer = HTTPBearer(auto_error=False, description="Access token Supabase")

SessionDep = Annotated[AsyncSession, Depends(get_session)]


async def get_claims(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    verifier: Annotated[TokenVerifier, Depends(get_token_verifier)],
) -> AuthClaims:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise AppError(401, "unauthorized", "Connexion requise.")
    claims = await verifier.verify(credentials.credentials)
    request.state.auth_user_id = claims.auth_user_id
    return claims


ClaimsDep = Annotated[AuthClaims, Depends(get_claims)]


async def get_current_user(claims: ClaimsDep, session: SessionDep) -> User:
    user = await session.scalar(
        select(User).where(User.auth_user_id == claims.auth_user_id, User.deleted_at.is_(None))
    )
    if user is None:
        # Le téléphone doit d'abord appeler POST /me/bootstrap après la connexion.
        raise AppError(409, "profile_missing", "Profil non créé : appelez /me/bootstrap.")
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


async def get_owned_shop(shop_id: uuid.UUID, user: User, session: AsyncSession) -> Shop:
    shop = await session.get(Shop, shop_id)
    if shop is None or shop.deleted_at is not None:
        raise not_found("boutique")
    if shop.owner_id != user.id:
        # Même réponse qu'une boutique inexistante : on ne révèle pas qu'elle existe.
        raise not_found("boutique")
    return shop


OWNER = "owner"
MANAGER = "manager"
SELLER = "seller"
ALL_ROLES = frozenset({OWNER, MANAGER, SELLER})
MANAGERS = frozenset({OWNER, MANAGER})


async def shop_role(session: AsyncSession, shop: Shop, user: User) -> str | None:
    """owner (propriétaire), manager (gérant), seller (vendeur), ou None : aucun accès."""
    if shop.owner_id == user.id:
        return OWNER
    return await session.scalar(
        select(ShopMember.role).where(ShopMember.shop_id == shop.id, ShopMember.user_id == user.id)
    )


async def get_shop_access(
    shop_id: uuid.UUID,
    user: User,
    session: AsyncSession,
    roles: frozenset[str] = ALL_ROLES,
    *,
    premium: bool = True,
) -> tuple[Shop, str]:
    """Boutique du propriétaire ou d'un employé, avec son rôle. Sans accès : 404 (on ne
    révèle pas qu'elle existe) ; rôle insuffisant : 403."""
    shop = await session.get(Shop, shop_id)
    if shop is None or shop.deleted_at is not None:
        raise not_found("boutique")
    role = await shop_role(session, shop, user)
    if role is None:
        raise not_found("boutique")
    if role not in roles:
        raise AppError(403, "forbidden_role", "Votre rôle dans cette boutique ne permet pas cela.")
    if role != OWNER and premium:
        # Les employés font partie du premium du patron (abonnement arrêté : accès suspendu).
        from app.services import subscriptions  # import local : évite un cycle

        if not await subscriptions.shop_is_premium(session, shop.id):
            raise subscriptions.premium_required("staff")
    return shop, role
