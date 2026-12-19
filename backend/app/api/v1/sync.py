"""Synchronisation hors ligne entre le téléphone (SQLite) et le serveur."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.api.deps import CurrentUser, SessionDep, get_shop_access
from app.core.config import get_settings
from app.core.errors import AppError
from app.core.rate_limit import rate_limit_user
from app.schemas.sync import PullOut, PushIn, PushOut
from app.services import sync

settings = get_settings()
router = APIRouter(
    prefix="/sync",
    tags=["synchronisation"],
    dependencies=[Depends(rate_limit_user(settings.rate_limit_sync, "sync"))],
)


@router.post(
    "/push",
    response_model=PushOut,
    summary="Envoyer un lot de changements du téléphone",
    description=(
        "Idempotent : renvoyer le même `batch_id` après une coupure renvoie le résultat "
        "déjà enregistré sans rien réappliquer. Le corps peut être compressé "
        "(`Content-Encoding: gzip`)."
    ),
)
async def push(payload: PushIn, user: CurrentUser, session: SessionDep) -> PushOut:
    if len(payload.changes) > settings.sync_push_max_changes:
        raise AppError(
            413,
            "batch_too_large",
            "Lot trop grand : envoyez moins de changements à la fois.",
            {"max_changes": settings.sync_push_max_changes},
        )
    _, role = await get_shop_access(payload.shop_id, user, session)
    return await sync.push(session, payload, user_id=user.id, role=role)


@router.get(
    "/pull",
    response_model=PullOut,
    summary="Recevoir les changements du serveur depuis le curseur",
    description="Répéter avec `cursor=next_cursor` tant que `has_more` est vrai.",
)
async def pull(
    user: CurrentUser,
    session: SessionDep,
    shop_id: uuid.UUID,
    cursor: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=500)] = 500,
) -> PullOut:
    _, role = await get_shop_access(shop_id, user, session)
    return await sync.pull(
        session, shop_id, cursor, min(limit, settings.sync_pull_max_limit), role=role
    )
