"""Marketplace (module 12) : annonces, photos, discussions, commandes, signalements.

Règles de confiance :
- le numéro de téléphone n'est jamais montré, sauf si son propriétaire le partage
  explicitement dans une discussion, ou le donne dans une commande ;
- publier demande d'accepter les règles (produit légal et autorisé) ;
- trois signalements de personnes différentes retirent l'annonce en attendant une vérification ;
- chacun peut bloquer ou signaler une personne depuis une discussion : plus de messages ni de
  commandes entre les deux, et ses annonces disparaissent de l'exploration ;
- le paiement en ligne n'est pas encore branché : seules les commandes « à la livraison »
  sont acceptées.
"""

import logging
import uuid
from datetime import UTC, datetime

from sqlalchemy import and_, delete, func, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, not_found
from app.models import (
    Conversation,
    Listing,
    ListingPhoto,
    ListingReport,
    Message,
    OnlinePayment,
    Order,
    Shop,
    User,
    UserBlock,
    UserReport,
)
from app.schemas.marketplace import (
    ConversationOut,
    ListingCard,
    ListingIn,
    ListingOut,
    ListingPage,
    MessageOut,
    MySpaceOut,
    MyStats,
    OrderIn,
    OrderOut,
    SellerOut,
)
from app.services import payments, push
from app.services.push import PushMessage

PHOTO_MAX_BYTES = 300 * 1024
PHOTOS_PER_USER = 200
REPORTS_TO_HIDE = 3
PAGE_SIZE = 20

logger = logging.getLogger("app.marketplace")


def photo_url(photo_id: uuid.UUID) -> str:
    return f"/api/v1/marketplace/photos/{photo_id}"


def _now() -> datetime:
    return datetime.now(UTC)


async def display_name(session: AsyncSession, user_id: uuid.UUID) -> str:
    """Nom affiché : la boutique du vendeur, sinon son prénom, sinon « Vendeur »."""
    shop = await session.scalar(
        select(Shop.name).where(Shop.owner_id == user_id, Shop.deleted_at.is_(None)).limit(1)
    )
    if shop:
        return shop
    name = await session.scalar(select(User.full_name).where(User.id == user_id))
    return (name or "").split(" ")[0] or "Vendeur"


async def _photos(
    session: AsyncSession, listing_ids: list[uuid.UUID]
) -> dict[uuid.UUID, list[str]]:
    if not listing_ids:
        return {}
    rows = await session.execute(
        select(ListingPhoto.listing_id, ListingPhoto.id)
        .where(ListingPhoto.listing_id.in_(listing_ids))
        .order_by(ListingPhoto.position)
    )
    out: dict[uuid.UUID, list[str]] = {}
    for listing_id, photo_id in rows:
        if listing_id is not None:
            out.setdefault(listing_id, []).append(photo_url(photo_id))
    return out


def _card(listing: Listing, photos: list[str]) -> ListingCard:
    return ListingCard(
        id=listing.id,
        title=listing.title,
        price=listing.price,
        condition=listing.condition,
        category=listing.category,
        city=listing.city,
        zone=listing.zone,
        photo=photos[0] if photos else None,
        status=listing.status,
        views=listing.views,
        published_at=listing.published_at,
    )


async def cards(session: AsyncSession, listings: list[Listing]) -> list[ListingCard]:
    photos = await _photos(session, [item.id for item in listings])
    return [_card(item, photos.get(item.id, [])) for item in listings]


# ---------------------------------------------------------------- Photos


def _is_image(data: bytes) -> bool:
    return data.startswith(b"\xff\xd8\xff") or data.startswith(b"\x89PNG\r\n\x1a\n")


async def save_photo(session: AsyncSession, user: User, data: bytes) -> ListingPhoto:
    if len(data) > PHOTO_MAX_BYTES:
        raise AppError(413, "photo_too_large", "Photo trop lourde (300 Ko au plus).")
    if not _is_image(data):
        raise AppError(422, "invalid_photo", "Seules les photos JPEG ou PNG sont acceptées.")
    count = await session.scalar(
        select(func.count()).select_from(ListingPhoto).where(ListingPhoto.owner_id == user.id)
    )
    if (count or 0) >= PHOTOS_PER_USER:
        raise AppError(409, "too_many_photos", "Trop de photos : supprimez d'anciennes annonces.")
    photo = ListingPhoto(owner_id=user.id, data=data)
    session.add(photo)
    await session.flush()
    return photo


async def get_photo(session: AsyncSession, photo_id: uuid.UUID) -> bytes:
    data = await session.scalar(select(ListingPhoto.data).where(ListingPhoto.id == photo_id))
    if data is None:
        raise not_found("photo")
    return data


# ---------------------------------------------------------------- Annonces


async def _own_listing(session: AsyncSession, user: User, listing_id: uuid.UUID) -> Listing:
    listing = await session.get(Listing, listing_id)
    if listing is None or listing.seller_id != user.id:
        raise not_found("annonce")
    return listing


async def save_listing(
    session: AsyncSession, user: User, listing_id: uuid.UUID, data: ListingIn
) -> Listing:
    """Création ou modification (même identifiant : idempotent)."""
    if data.publish and not data.legal_confirmed:
        raise AppError(
            422, "legal_confirmation_required", "Confirmez que le produit est légal et autorisé."
        )
    if not data.accepts_cash_on_delivery and not data.accepts_online:
        raise AppError(422, "payment_required", "Choisissez au moins un moyen de paiement.")
    listing = await session.get(Listing, listing_id)
    if listing is not None and listing.seller_id != user.id:
        raise AppError(409, "id_conflict", "Identifiant déjà utilisé.")
    fields = data.model_dump(exclude={"photo_ids", "publish", "legal_confirmed"})
    if listing is None:
        listing = Listing(id=listing_id, seller_id=user.id, status="draft", **fields)
        session.add(listing)
    else:
        if listing.status == "removed":
            raise AppError(409, "listing_removed", "Cette annonce a été retirée.")
        for key, value in fields.items():
            setattr(listing, key, value)
    if data.publish and listing.status == "draft":
        listing.status = "active"
        listing.published_at = _now()
    await session.flush()

    # Photos : seulement celles de l'utilisateur, dans l'ordre choisi (la 1re = couverture).
    if data.photo_ids:
        owned = set(
            await session.scalars(
                select(ListingPhoto.id).where(
                    ListingPhoto.id.in_(data.photo_ids), ListingPhoto.owner_id == user.id
                )
            )
        )
        if owned != set(data.photo_ids):
            raise AppError(422, "invalid_photo", "Photo inconnue.")
    await session.execute(
        update(ListingPhoto)
        .where(ListingPhoto.listing_id == listing.id, ListingPhoto.id.not_in(data.photo_ids))
        .values(listing_id=None)
    )
    for position, photo_id in enumerate(data.photo_ids):
        await session.execute(
            update(ListingPhoto)
            .where(ListingPhoto.id == photo_id)
            .values(listing_id=listing.id, position=position)
        )
    return listing


async def set_status(
    session: AsyncSession, user: User, listing_id: uuid.UUID, status: str
) -> Listing:
    listing = await _own_listing(session, user, listing_id)
    if listing.status == "removed" and status != "removed":
        raise AppError(409, "listing_removed", "Cette annonce a été retirée.")
    if status == "active" and listing.published_at is None:
        listing.published_at = _now()
    listing.status = status
    await session.flush()
    return listing


async def browse(
    session: AsyncSession,
    *,
    viewer: User | None = None,
    q: str | None,
    category: str | None,
    city: str | None,
    before: datetime | None,
    limit: int = PAGE_SIZE,
    others_only: bool = False,
) -> ListingPage:
    conditions = [Listing.status == "active"]
    if viewer is not None and others_only:
        # Accueil de l'application : seulement ce que vendent les autres.
        conditions.append(Listing.seller_id != viewer.id)
    if viewer is not None:
        # Les annonces des personnes que j'ai bloquées ne s'affichent plus.
        conditions.append(
            Listing.seller_id.not_in(
                select(UserBlock.blocked_id).where(UserBlock.blocker_id == viewer.id)
            )
        )
    if q:
        pattern = f"%{q.strip()[:60].replace('%', '').replace('_', '')}%"
        conditions.append(or_(Listing.title.ilike(pattern), Listing.description.ilike(pattern)))
    if category:
        conditions.append(Listing.category == category)
    if city:
        conditions.append(Listing.city.ilike(f"{city.strip()[:60]}%"))
    if before:
        conditions.append(Listing.published_at < before)
    rows = list(
        await session.scalars(
            select(Listing)
            .where(*conditions)
            .order_by(Listing.published_at.desc())
            .limit(limit + 1)
        )
    )
    more = len(rows) > limit
    rows = rows[:limit]
    return ListingPage(
        items=await cards(session, rows),
        next_before=rows[-1].published_at if more and rows else None,
    )


async def detail(session: AsyncSession, user: User, listing_id: uuid.UUID) -> ListingOut:
    listing = await session.get(Listing, listing_id)
    mine = listing is not None and listing.seller_id == user.id
    if listing is None or (not mine and listing.status not in ("active", "sold")):
        raise not_found("annonce")
    if not mine and listing.status == "active":
        listing.views += 1
        await session.flush()
    seller = await session.get(User, listing.seller_id)
    assert seller is not None
    active = await session.scalar(
        select(func.count())
        .select_from(Listing)
        .where(Listing.seller_id == seller.id, Listing.status == "active")
    )
    photos = (await _photos(session, [listing.id])).get(listing.id, [])
    card = _card(listing, photos)
    return ListingOut(
        **card.model_dump(),
        description=listing.description,
        delivery_fee=listing.delivery_fee,
        accepts_cash_on_delivery=listing.accepts_cash_on_delivery,
        accepts_online=listing.accepts_online,
        photos=photos,
        seller=SellerOut(
            name=await display_name(session, seller.id),
            phone_verified=bool(seller.phone),
            member_since=seller.created_at.date(),
            active_listings=active or 0,
        ),
        is_mine=mine,
        created_at=listing.created_at,
    )


async def report(session: AsyncSession, user: User, listing_id: uuid.UUID, reason: str) -> None:
    listing = await session.get(Listing, listing_id)
    if listing is None or listing.status != "active" or listing.seller_id == user.id:
        raise not_found("annonce")
    await session.execute(
        insert(ListingReport)
        .values(id=uuid.uuid4(), listing_id=listing_id, reporter_id=user.id, reason=reason)
        .on_conflict_do_nothing(index_elements=["listing_id", "reporter_id"])
    )
    count = await session.scalar(
        select(func.count())
        .select_from(ListingReport)
        .where(ListingReport.listing_id == listing_id)
    )
    if (count or 0) >= REPORTS_TO_HIDE:
        listing.status = "removed"
    await session.flush()


# ---------------------------------------------------------------- Blocages


async def blocks_between(
    session: AsyncSession, me: uuid.UUID, other: uuid.UUID
) -> tuple[bool, bool]:
    """(je l'ai bloqué, il m'a bloqué)."""
    rows = set(
        await session.execute(
            select(UserBlock.blocker_id).where(
                or_(
                    and_(UserBlock.blocker_id == me, UserBlock.blocked_id == other),
                    and_(UserBlock.blocker_id == other, UserBlock.blocked_id == me),
                )
            )
        )
    )
    blockers = {r[0] for r in rows}
    return me in blockers, other in blockers


BLOCKED = AppError(403, "blocked", "Vous ne pouvez plus échanger avec cette personne.")


# ---------------------------------------------------------------- Discussions


def _role(conv: Conversation, user: User) -> str:
    return "buyer" if conv.buyer_id == user.id else "seller"


async def _conversation_out(
    session: AsyncSession, conv: Conversation, user: User
) -> ConversationOut:
    role = _role(conv, user)
    other_id = conv.seller_id if role == "buyer" else conv.buyer_id
    other_shared = conv.seller_phone_shared if role == "buyer" else conv.buyer_phone_shared
    my_read = conv.buyer_read_at if role == "buyer" else conv.seller_read_at
    listing = await session.get(Listing, conv.listing_id)
    assert listing is not None
    last = await session.scalar(
        select(Message)
        .where(Message.conversation_id == conv.id)
        .order_by(Message.created_at.desc())
        .limit(1)
    )
    unread = bool(
        last and last.sender_id != user.id and (my_read is None or last.created_at > my_read)
    )
    blocked_by_me, blocked_me = await blocks_between(session, user.id, other_id)
    other_phone = None
    if other_shared and not (blocked_by_me or blocked_me):
        other_phone = await session.scalar(select(User.phone).where(User.id == other_id))
    return ConversationOut(
        id=conv.id,
        listing=(await cards(session, [listing]))[0],
        my_role=role,
        other_name=await display_name(session, other_id),
        other_phone=other_phone,
        my_phone_shared=conv.buyer_phone_shared if role == "buyer" else conv.seller_phone_shared,
        last_message=last.body[:120] if last else None,
        last_message_at=last.created_at if last else None,
        unread=unread,
        blocked_by_me=blocked_by_me,
        can_write=not (blocked_by_me or blocked_me),
    )


async def _my_conversation(session: AsyncSession, user: User, conv_id: uuid.UUID) -> Conversation:
    conv = await session.get(Conversation, conv_id)
    if conv is None or user.id not in (conv.buyer_id, conv.seller_id):
        raise not_found("discussion")
    return conv


async def open_conversation(
    session: AsyncSession, user: User, listing_id: uuid.UUID
) -> ConversationOut:
    listing = await session.get(Listing, listing_id)
    if listing is None or listing.status not in ("active", "sold"):
        raise not_found("annonce")
    if listing.seller_id == user.id:
        raise AppError(409, "own_listing", "C'est votre propre annonce.")
    existing = await session.scalar(
        select(Conversation).where(
            Conversation.listing_id == listing_id, Conversation.buyer_id == user.id
        )
    )
    if existing is None and any(await blocks_between(session, user.id, listing.seller_id)):
        raise BLOCKED
    await session.execute(
        insert(Conversation)
        .values(
            id=uuid.uuid4(), listing_id=listing_id, buyer_id=user.id, seller_id=listing.seller_id
        )
        .on_conflict_do_nothing(index_elements=["listing_id", "buyer_id"])
    )
    conv = await session.scalar(
        select(Conversation).where(
            Conversation.listing_id == listing_id, Conversation.buyer_id == user.id
        )
    )
    assert conv is not None
    return await _conversation_out(session, conv, user)


async def conversations(session: AsyncSession, user: User) -> list[ConversationOut]:
    rows = await session.scalars(
        select(Conversation)
        .where(or_(Conversation.buyer_id == user.id, Conversation.seller_id == user.id))
        .order_by(Conversation.last_message_at.desc().nulls_last(), Conversation.created_at.desc())
        .limit(100)
    )
    return [await _conversation_out(session, c, user) for c in rows]


async def thread(
    session: AsyncSession, user: User, conv_id: uuid.UUID, after: datetime | None
) -> tuple[ConversationOut, list[MessageOut]]:
    conv = await _my_conversation(session, user, conv_id)
    conditions = [Message.conversation_id == conv.id]
    if after:
        conditions.append(Message.created_at > after)
    rows = await session.scalars(
        select(Message).where(*conditions).order_by(Message.created_at).limit(200)
    )
    messages = [
        MessageOut(id=m.id, mine=m.sender_id == user.id, body=m.body, created_at=m.created_at)
        for m in rows
    ]
    # Lu jusqu'à maintenant.
    if _role(conv, user) == "buyer":
        conv.buyer_read_at = _now()
    else:
        conv.seller_read_at = _now()
    await session.flush()
    return await _conversation_out(session, conv, user), messages


async def send_message(
    session: AsyncSession, user: User, conv_id: uuid.UUID, message_id: uuid.UUID, body: str
) -> MessageOut:
    conv = await _my_conversation(session, user, conv_id)
    other_id = conv.seller_id if _role(conv, user) == "buyer" else conv.buyer_id
    existing = await session.get(Message, message_id)
    if existing is None and any(await blocks_between(session, user.id, other_id)):
        raise BLOCKED
    if existing is not None:
        if existing.conversation_id != conv.id or existing.sender_id != user.id:
            raise AppError(409, "id_conflict", "Identifiant déjà utilisé.")
    else:
        existing = Message(id=message_id, conversation_id=conv.id, sender_id=user.id, body=body)
        session.add(existing)
        await session.flush()
        await session.refresh(existing)
        conv.last_message_at = existing.created_at
        if _role(conv, user) == "buyer":
            conv.buyer_read_at = existing.created_at
            recipient = conv.seller_id
        else:
            conv.seller_read_at = existing.created_at
            recipient = conv.buyer_id
        await session.flush()
        push.queue(
            session,
            recipient,
            PushMessage(
                title=await display_name(session, user.id),
                body=body[:120],
                data={"type": "message", "conversation_id": str(conv.id)},
            ),
        )
    return MessageOut(id=existing.id, mine=True, body=existing.body, created_at=existing.created_at)


async def share_phone(session: AsyncSession, user: User, conv_id: uuid.UUID) -> ConversationOut:
    conv = await _my_conversation(session, user, conv_id)
    if not user.phone:
        raise AppError(409, "no_phone", "Aucun numéro sur votre compte.")
    if _role(conv, user) == "buyer":
        conv.buyer_phone_shared = True
    else:
        conv.seller_phone_shared = True
    await session.flush()
    return await _conversation_out(session, conv, user)


def _other(conv: Conversation, user: User) -> uuid.UUID:
    return conv.seller_id if _role(conv, user) == "buyer" else conv.buyer_id


async def _block(session: AsyncSession, blocker: uuid.UUID, blocked: uuid.UUID) -> None:
    await session.execute(
        insert(UserBlock)
        .values(blocker_id=blocker, blocked_id=blocked)
        .on_conflict_do_nothing(index_elements=["blocker_id", "blocked_id"])
    )


async def block(session: AsyncSession, user: User, conv_id: uuid.UUID) -> ConversationOut:
    conv = await _my_conversation(session, user, conv_id)
    await _block(session, user.id, _other(conv, user))
    await session.flush()
    return await _conversation_out(session, conv, user)


async def unblock(session: AsyncSession, user: User, conv_id: uuid.UUID) -> ConversationOut:
    conv = await _my_conversation(session, user, conv_id)
    await session.execute(
        delete(UserBlock).where(
            UserBlock.blocker_id == user.id, UserBlock.blocked_id == _other(conv, user)
        )
    )
    await session.flush()
    return await _conversation_out(session, conv, user)


async def report_user(
    session: AsyncSession, user: User, conv_id: uuid.UUID, reason: str, *, also_block: bool
) -> ConversationOut:
    """Signalement examiné par l'équipe (table user_reports) ; bloque aussi par défaut."""
    conv = await _my_conversation(session, user, conv_id)
    other = _other(conv, user)
    await session.execute(
        insert(UserReport)
        .values(
            id=uuid.uuid4(),
            reporter_id=user.id,
            reported_id=other,
            conversation_id=conv.id,
            reason=reason,
        )
        .on_conflict_do_nothing(index_elements=["reporter_id", "reported_id"])
    )
    if also_block:
        await _block(session, user.id, other)
    await session.flush()
    total = await session.scalar(
        select(func.count()).select_from(UserReport).where(UserReport.reported_id == other)
    )
    logger.warning(
        "user_reported",
        extra={"reported_id": str(other), "reason": reason, "reports": total or 0},
    )
    return await _conversation_out(session, conv, user)


# ---------------------------------------------------------------- Commandes


async def _order_out(session: AsyncSession, order: Order, user: User) -> OrderOut:
    role = "buyer" if order.buyer_id == user.id else "seller"
    listing = await session.get(Listing, order.listing_id)
    assert listing is not None
    other = order.seller_id if role == "buyer" else order.buyer_id
    payment = await session.scalar(
        select(OnlinePayment)
        .where(OnlinePayment.order_id == order.id)
        .order_by(OnlinePayment.created_at.desc())
        .limit(1)
    )
    return OrderOut(
        payment_id=payment.id if payment else None,
        checkout_url=payment.checkout_url
        if payment and payment.status == "pending" and order.status == "unpaid"
        else None,
        paid_online=bool(order.paid_at),
        id=order.id,
        listing=(await cards(session, [listing]))[0],
        my_role=role,
        other_name=await display_name(session, other),
        price=order.price,
        delivery_fee=order.delivery_fee,
        total=order.total,
        payment_method=order.payment_method,
        delivery_address=order.delivery_address,
        buyer_phone=order.buyer_phone,
        status=order.status,
        created_at=order.created_at,
    )


async def place_order(
    session: AsyncSession, user: User, listing_id: uuid.UUID, data: OrderIn
) -> tuple[OrderOut, bool]:
    existing = await session.get(Order, data.id)
    if existing is not None:
        if existing.buyer_id != user.id:
            raise AppError(409, "id_conflict", "Identifiant déjà utilisé.")
        return await _order_out(session, existing, user), False
    listing = await session.get(Listing, listing_id)
    if listing is None or listing.status != "active":
        raise AppError(409, "listing_unavailable", "Cette annonce n'est plus disponible.")
    if listing.seller_id == user.id:
        raise AppError(409, "own_listing", "C'est votre propre annonce.")
    if any(await blocks_between(session, user.id, listing.seller_id)):
        raise AppError(409, "listing_unavailable", "Cette annonce n'est plus disponible.")
    online = data.payment_method == "online"
    if online:
        payments.provider_or_error()  # 409 online_payment_unavailable si pas configuré
        if not listing.accepts_online:
            raise AppError(
                409, "payment_not_accepted", "Le vendeur n'accepte pas ce moyen de paiement."
            )
    elif not listing.accepts_cash_on_delivery:
        raise AppError(
            409, "payment_not_accepted", "Le vendeur n'accepte pas ce moyen de paiement."
        )
    order = Order(
        id=data.id,
        listing_id=listing.id,
        buyer_id=user.id,
        seller_id=listing.seller_id,
        price=listing.price,
        delivery_fee=listing.delivery_fee,
        total=listing.price + listing.delivery_fee,
        payment_method=data.payment_method,
        delivery_address=data.delivery_address,
        buyer_phone=data.phone.replace(" ", ""),
        # Payée en ligne : invisible pour le vendeur tant que le paiement n'est pas reçu.
        status="unpaid" if online else "pending",
    )
    session.add(order)
    await session.flush()
    await session.refresh(order)
    if online:
        await payments.start_order(session, user, order, listing)
    else:
        notify_new_order(session, order, listing.title)
    return await _order_out(session, order, user), True


async def orders(session: AsyncSession, user: User) -> tuple[list[OrderOut], list[OrderOut]]:
    rows = list(
        await session.scalars(
            select(Order)
            .where(or_(Order.buyer_id == user.id, Order.seller_id == user.id))
            .order_by(Order.created_at.desc())
            .limit(100)
        )
    )
    out = [await _order_out(session, o, user) for o in rows]
    # Le vendeur ne voit une commande payée en ligne qu'une fois le paiement reçu.
    sold = [o for o in out if o.my_role == "seller" and o.status != "unpaid"]
    return [o for o in out if o.my_role == "buyer"], sold


def notify_new_order(session: AsyncSession, order: Order, title: str) -> None:
    push.queue(
        session,
        order.seller_id,
        PushMessage(
            title="Nouvelle commande",
            body=f"{title} · {order.total:,} F".replace(",", " "),
            data={"type": "order", "order_id": str(order.id), "role": "seller"},
        ),
    )


ORDER_TEXT = {
    "confirmed": "Votre commande est confirmée par le vendeur.",
    "completed": "Commande livrée. Merci !",
    "cancelled": "La commande a été annulée.",
}


ALLOWED = {
    # (rôle, état actuel) -> états possibles
    ("seller", "pending"): {"confirmed", "cancelled"},
    ("seller", "confirmed"): {"completed", "cancelled"},
    ("buyer", "pending"): {"cancelled"},
    ("buyer", "unpaid"): {"cancelled"},
}


async def set_order_status(
    session: AsyncSession, user: User, order_id: uuid.UUID, status: str
) -> OrderOut:
    order = await session.get(Order, order_id)
    if order is None or user.id not in (order.buyer_id, order.seller_id):
        raise not_found("commande")
    role = "buyer" if order.buyer_id == user.id else "seller"
    if status not in ALLOWED.get((role, order.status), set()):
        raise AppError(409, "invalid_transition", "Cette action n'est pas possible maintenant.")
    order.status = status
    listing = await session.get(Listing, order.listing_id)
    other = order.buyer_id if role == "seller" else order.seller_id
    push.queue(
        session,
        other,
        PushMessage(
            title=listing.title if listing else "Commande",
            body=ORDER_TEXT[status],
            data={
                "type": "order",
                "order_id": str(order.id),
                "role": "buyer" if role == "seller" else "seller",
            },
        ),
    )
    if status == "completed":
        await session.execute(
            update(Listing).where(Listing.id == order.listing_id).values(status="sold")
        )
    await session.flush()
    return await _order_out(session, order, user)


# ---------------------------------------------------------------- Mon espace


async def my_space(session: AsyncSession, user: User) -> MySpaceOut:
    mine = list(
        await session.scalars(
            select(Listing)
            .where(Listing.seller_id == user.id, Listing.status != "removed")
            .order_by(Listing.updated_at.desc())
        )
    )
    convs = await conversations(session, user)
    to_handle = await session.scalar(
        select(func.count())
        .select_from(Order)
        .where(Order.seller_id == user.id, Order.status.in_(("pending", "confirmed")))
    )
    return MySpaceOut(
        name=await display_name(session, user.id),
        member_since=user.created_at.date(),
        stats=MyStats(
            active=sum(1 for item in mine if item.status == "active"),
            drafts=sum(1 for item in mine if item.status == "draft"),
            sold=sum(1 for item in mine if item.status == "sold"),
            unread_conversations=sum(1 for c in convs if c.unread),
            orders_to_handle=to_handle or 0,
        ),
        listings=await cards(session, mine),
    )
