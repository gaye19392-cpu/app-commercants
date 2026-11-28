"""Dépendances communes : session de base, utilisateur connecté, boutique possédée."""

import uuid
from typing import Annotated

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, not_found
from app.core.security import AuthClaims, TokenVerifier, get_token_verifier
from app.db.session import get_session
from app.models import Shop, User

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
