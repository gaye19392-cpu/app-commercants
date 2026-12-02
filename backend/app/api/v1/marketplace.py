"""Module 12 · Marketplace : annonces, photos, discussions, commandes."""

import base64
import binascii
import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response
from pydantic import BaseModel, Field

from app.api.deps import CurrentUser, SessionDep
from app.core.config import get_settings
from app.core.errors import AppError
from app.core.rate_limit import rate_limit_user
from app.schemas.marketplace import (
    Category,
    ConversationOut,
    ListingIn,
    ListingOut,
    ListingPage,
    MessageIn,
    MessageOut,
    MySpaceOut,
    OrderIn,
    OrderOut,
    OrdersOut,
    OrderStatusIn,
    PhotoOut,
    ReportIn,
    StatusIn,
    ThreadOut,
    UserReportIn,
)
from app.services import marketplace as svc

router = APIRouter(
    prefix="/marketplace",
    tags=["marketplace"],
    dependencies=[Depends(rate_limit_user(get_settings().rate_limit_default, "default"))],
)
# Les photos sont affichées par le composant Image, sans jeton :
# lecture publique (identifiant non devinable).
photos = APIRouter(prefix="/marketplace", tags=["marketplace"])
chat_limit = [Depends(rate_limit_user("30/minute", "chat"))]


class PhotoIn(BaseModel):
    data: str = Field(description="Image JPEG ou PNG en base64 (300 Ko au plus une fois décodée)")


@router.post("/photos", response_model=PhotoOut, status_code=201, summary="Envoyer une photo")
async def upload_photo(body: PhotoIn, user: CurrentUser, session: SessionDep) -> PhotoOut:
    try:
        data = base64.b64decode(body.data, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise AppError(422, "invalid_photo", "Photo illisible.") from exc
    photo = await svc.save_photo(session, user, data)
    await session.commit()
    return PhotoOut(id=photo.id, url=svc.photo_url(photo.id))


@photos.get("/photos/{photo_id}", summary="Photo d'une annonce", response_class=Response)
async def get_photo(photo_id: uuid.UUID, session: SessionDep) -> Response:
    data = await svc.get_photo(session, photo_id)
    kind = "image/png" if data.startswith(b"\x89PNG") else "image/jpeg"
    return Response(data, media_type=kind, headers={"Cache-Control": "public, max-age=604800"})


@router.get("/listings", response_model=ListingPage, summary="Explorer les annonces")
async def browse(
    session: SessionDep,
    user: CurrentUser,
    q: Annotated[str | None, Query(max_length=60)] = None,
    category: Category | None = None,
    city: Annotated[str | None, Query(max_length=60)] = None,
    before: datetime | None = None,
    others: Annotated[
        bool, Query(description="Seulement les annonces des autres (accueil)")
    ] = False,
    limit: Annotated[int, Query(ge=1, le=svc.PAGE_SIZE)] = svc.PAGE_SIZE,
) -> ListingPage:
    return await svc.browse(
        session,
        viewer=user,
        q=q,
        category=category,
        city=city,
        before=before,
        others_only=others,
        limit=limit,
    )


@router.get("/listings/{listing_id}", response_model=ListingOut, summary="Détail d'une annonce")
async def get_listing(listing_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> ListingOut:
    out = await svc.detail(session, user, listing_id)
    await session.commit()
    return out


@router.put(
    "/listings/{listing_id}", response_model=ListingOut, summary="Créer ou modifier une annonce"
)
async def put_listing(
    listing_id: uuid.UUID, data: ListingIn, user: CurrentUser, session: SessionDep
) -> ListingOut:
    await svc.save_listing(session, user, listing_id, data)
    out = await svc.detail(session, user, listing_id)
    await session.commit()
    return out


@router.post(
    "/listings/{listing_id}/status",
    response_model=ListingOut,
    summary="Publier, marquer vendu, retirer",
)
async def listing_status(
    listing_id: uuid.UUID, data: StatusIn, user: CurrentUser, session: SessionDep
) -> ListingOut:
    await svc.set_status(session, user, listing_id, data.status)
    out = await svc.detail(session, user, listing_id)
    await session.commit()
    return out


@router.post("/listings/{listing_id}/report", status_code=204, summary="Signaler une annonce")
async def report_listing(
    listing_id: uuid.UUID, data: ReportIn, user: CurrentUser, session: SessionDep
) -> Response:
    await svc.report(session, user, listing_id, data.reason)
    await session.commit()
    return Response(status_code=204)


@router.get("/me", response_model=MySpaceOut, summary="Mon espace vendeur")
async def my_space(user: CurrentUser, session: SessionDep) -> MySpaceOut:
    return await svc.my_space(session, user)


@router.post(
    "/listings/{listing_id}/conversation",
    response_model=ConversationOut,
    summary="Discuter avec le vendeur",
)
async def open_conversation(
    listing_id: uuid.UUID, user: CurrentUser, session: SessionDep
) -> ConversationOut:
    out = await svc.open_conversation(session, user, listing_id)
    await session.commit()
    return out


@router.get("/conversations", response_model=list[ConversationOut], summary="Mes discussions")
async def list_conversations(user: CurrentUser, session: SessionDep) -> list[ConversationOut]:
    return await svc.conversations(session, user)


@router.get(
    "/conversations/{conv_id}", response_model=ThreadOut, summary="Messages d'une discussion"
)
async def get_thread(
    conv_id: uuid.UUID, user: CurrentUser, session: SessionDep, after: datetime | None = None
) -> ThreadOut:
    conversation, messages = await svc.thread(session, user, conv_id, after)
    await session.commit()
    return ThreadOut(conversation=conversation, messages=messages)


@router.post(
    "/conversations/{conv_id}/messages",
    response_model=MessageOut,
    status_code=201,
    dependencies=chat_limit,
    summary="Envoyer un message",
)
async def post_message(
    conv_id: uuid.UUID, data: MessageIn, user: CurrentUser, session: SessionDep
) -> MessageOut:
    out = await svc.send_message(session, user, conv_id, data.id, data.body)
    await session.commit()
    return out


@router.post(
    "/conversations/{conv_id}/share-phone",
    response_model=ConversationOut,
    summary="Partager mon numéro",
)
async def share_phone(
    conv_id: uuid.UUID, user: CurrentUser, session: SessionDep
) -> ConversationOut:
    out = await svc.share_phone(session, user, conv_id)
    await session.commit()
    return out


@router.post(
    "/conversations/{conv_id}/block",
    response_model=ConversationOut,
    summary="Bloquer cette personne",
)
async def block_user(conv_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> ConversationOut:
    out = await svc.block(session, user, conv_id)
    await session.commit()
    return out


@router.delete(
    "/conversations/{conv_id}/block",
    response_model=ConversationOut,
    summary="Débloquer cette personne",
)
async def unblock_user(
    conv_id: uuid.UUID, user: CurrentUser, session: SessionDep
) -> ConversationOut:
    out = await svc.unblock(session, user, conv_id)
    await session.commit()
    return out


@router.post(
    "/conversations/{conv_id}/report",
    response_model=ConversationOut,
    summary="Signaler cette personne (et la bloquer)",
)
async def report_user(
    conv_id: uuid.UUID, data: UserReportIn, user: CurrentUser, session: SessionDep
) -> ConversationOut:
    out = await svc.report_user(session, user, conv_id, data.reason, also_block=data.block)
    await session.commit()
    return out


@router.post("/listings/{listing_id}/orders", response_model=OrderOut, summary="Commander")
async def place_order(
    listing_id: uuid.UUID, data: OrderIn, user: CurrentUser, session: SessionDep, response: Response
) -> OrderOut:
    out, created = await svc.place_order(session, user, listing_id, data)
    await session.commit()
    response.status_code = 201 if created else 200
    return out


@router.get("/orders", response_model=OrdersOut, summary="Mes commandes (achats et ventes)")
async def list_orders(user: CurrentUser, session: SessionDep) -> OrdersOut:
    bought, sold = await svc.orders(session, user)
    return OrdersOut(bought=bought, sold=sold)


@router.post(
    "/orders/{order_id}/status", response_model=OrderOut, summary="Confirmer, livrer, annuler"
)
async def order_status(
    order_id: uuid.UUID, data: OrderStatusIn, user: CurrentUser, session: SessionDep
) -> OrderOut:
    out = await svc.set_order_status(session, user, order_id, data.status)
    await session.commit()
    return out
