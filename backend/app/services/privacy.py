"""Droits du commerçant sur ses données : export complet et suppression du compte.

Export : tout ce que le serveur garde sur l'utilisateur et ses boutiques, en JSON lisible.
Suppression : les lignes de l'utilisateur sont effacées (les clés étrangères ON DELETE
CASCADE emportent boutiques, ventes, dettes…), puis le compte de connexion Supabase est
supprimé si la clé service_role est configurée. Seule une trace minimale reste dans le
journal d'audit (date et identifiant interne, sans nom ni téléphone).
"""

import logging
import uuid
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any, cast

import httpx
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.models import (
    SYNCED_MODELS,
    Device,
    GroupOrder,
    GroupOrderParticipant,
    Listing,
    Message,
    Order,
    Shop,
    ShopBadge,
    ShopOrder,
    Subscription,
    TrustScore,
    User,
)
from app.services.accounts import audit

logger = logging.getLogger(__name__)

# Tables synchronisées : toutes ont une colonne shop_id (SyncMixin).
SYNCED = cast(list[Any], SYNCED_MODELS)

EXPORT_FORMAT = "mon-commerce-export/1"
# Colonnes techniques sans intérêt pour le commerçant, ou non sérialisables (position PostGIS).
SKIPPED = {"server_seq", "location"}


def _value(value: Any) -> Any:
    if isinstance(value, uuid.UUID):
        return str(value)
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    if isinstance(value, (str, int, float, bool, list, dict)) or value is None:
        return value
    return str(value)


def _row(obj: Any) -> dict[str, Any]:
    return {
        col.name: _value(getattr(obj, col.key))
        for col in obj.__mapper__.columns
        if col.name not in SKIPPED
    }


async def _rows(session: AsyncSession, model: Any, *where: Any) -> list[dict[str, Any]]:
    result = await session.scalars(select(model).where(*where))
    return [_row(o) for o in result]


async def export_user(session: AsyncSession, user: User) -> dict[str, Any]:
    shops = list(await session.scalars(select(Shop).where(Shop.owner_id == user.id)))
    out: dict[str, Any] = {
        "format": EXPORT_FORMAT,
        "exported_at": datetime.now(UTC).isoformat(),
        "user": _row(user),
        "devices": await _rows(session, Device, Device.user_id == user.id),
        "subscriptions": await _rows(session, Subscription, Subscription.user_id == user.id),
        "shops": [],
        "marketplace": {
            "listings": await _rows(session, Listing, Listing.seller_id == user.id),
            "orders": await _rows(
                session, Order, (Order.buyer_id == user.id) | (Order.seller_id == user.id)
            ),
            "messages_sent": await _rows(session, Message, Message.sender_id == user.id),
        },
    }
    for shop in shops:
        data: dict[str, Any] = {"shop": _row(shop)}
        for model in SYNCED:
            data[model.__tablename__] = await _rows(session, model, model.shop_id == shop.id)
        data["trust_scores"] = await _rows(session, TrustScore, TrustScore.shop_id == shop.id)
        data["group_orders_organized"] = await _rows(
            session, GroupOrder, GroupOrder.organizer_shop_id == shop.id
        )
        data["group_order_participations"] = await _rows(
            session, GroupOrderParticipant, GroupOrderParticipant.shop_id == shop.id
        )
        data["badges"] = await _rows(session, ShopBadge, ShopBadge.shop_id == shop.id)
        data["online_orders"] = await _rows(session, ShopOrder, ShopOrder.shop_id == shop.id)
        out["shops"].append(data)
    await audit(session, user.id, "data_exported", shops=len(shops))
    return out


async def _delete_auth_user(auth_user_id: uuid.UUID) -> bool:
    """Supprime le compte de connexion (Supabase Auth). Faux si la clé n'est pas configurée."""
    settings = get_settings()
    key = settings.supabase_service_role_key
    if not key:
        logger.warning("suppression Supabase Auth impossible : clé service_role absente")
        return False
    url = f"{settings.supabase_base_url}/auth/v1/admin/users/{auth_user_id}"
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            r = await client.delete(url, headers={"apikey": key, "Authorization": f"Bearer {key}"})
    except httpx.HTTPError as exc:
        logger.warning("suppression Supabase Auth échouée", extra={"error": type(exc).__name__})
        return False
    if r.status_code not in (200, 204, 404):
        logger.warning("suppression Supabase Auth refusée", extra={"status": r.status_code})
        return False
    return True


async def delete_user(session: AsyncSession, user: User) -> bool:
    """Efface toutes les données de l'utilisateur.

    Renvoie vrai si le compte de connexion Supabase est aussi supprimé.
    """
    user_id, auth_user_id = user.id, user.auth_user_id
    shop_ids = list(await session.scalars(select(Shop.id).where(Shop.owner_id == user_id)))
    # Les écritures liées entre elles (annulations, paiements) sont supprimées table par
    # table, des enfants vers les parents, pour ne pas dépendre de l'ordre des cascades.
    if shop_ids:
        for model in reversed(SYNCED):
            in_shops = model.shop_id.in_(shop_ids)
            if hasattr(model, "reverses_id"):
                # D'abord les écritures d'annulation (clé RESTRICT vers l'écriture annulée).
                reversal = model.reverses_id.isnot(None)
                await session.execute(delete(model).where(in_shops, reversal))
            await session.execute(delete(model).where(in_shops))
    await session.execute(delete(User).where(User.id == user_id))
    await audit(session, user_id, "account_deleted", shops=len(shop_ids))
    await session.commit()
    return await _delete_auth_user(auth_user_id)
