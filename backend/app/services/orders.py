"""Commandes en ligne : le client commande depuis la page publique, la boutique la reçoit
dans l'application (notification), la prépare puis la transforme en vente.

Sécurité :
- seule une boutique visible qui accepte les commandes en reçoit ;
- les prix sont recalculés ici (promotion, prix de gros), jamais repris du navigateur ;
- seuls les produits en stock peuvent être commandés, en quantités raisonnables ;
- au plus MAX_OPEN commandes en attente par boutique, et un même numéro ne peut pas
  envoyer plus de MAX_PER_PHONE commandes en attente (contre les abus).
"""

import re
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError, not_found
from app.models import Product, Shop, ShopMember, ShopOrder
from app.services import push
from app.services.debts import today_in_dakar
from app.services.public import promo_active
from app.services.push import PushMessage

MAX_LINES = 30
MAX_QTY = 999
MAX_OPEN = 200
MAX_PER_PHONE = 3
OPEN = ("new", "ready")


def order_error(code: str, message: str) -> AppError:
    return AppError(422, code, message)


def normalize_customer_phone(raw: str) -> str | None:
    """« 77 123 45 67 », « +221 77… », « 00221… » → « +22177… » (numéro sénégalais par défaut)."""
    digits = re.sub(r"[\s.\-()]", "", raw or "")
    if digits.startswith("00"):
        digits = "+" + digits[2:]
    if re.fullmatch(r"[37][0-9]{8}", digits):
        digits = "+221" + digits
    elif re.fullmatch(r"221[0-9]{9}", digits):
        digits = "+" + digits
    return digits if re.fullmatch(r"\+[0-9]{8,15}", digits) else None


def unit_price(p: Product, qty: int) -> tuple[int, int | None]:
    """Prix facturé à l'unité pour cette quantité (le plus bas entre promotion et prix de gros),
    et le prix normal barré s'il est plus haut."""
    price = (
        p.promo_price
        if promo_active(p, today_in_dakar()) and p.promo_price is not None
        else p.sell_price
    )
    if (
        p.wholesale_price is not None
        and p.wholesale_min_qty is not None
        and qty >= p.wholesale_min_qty
        and p.wholesale_price < price
    ):
        price = p.wholesale_price
    return price, (p.sell_price if price < p.sell_price else None)


@dataclass
class OrderInput:
    name: str
    phone: str
    delivery: bool
    address: str | None
    note: str | None
    quantities: dict[uuid.UUID, int]


def check_quantities(quantities: dict[uuid.UUID, int]) -> dict[uuid.UUID, int]:
    wanted = {pid: q for pid, q in quantities.items() if q > 0}
    if not wanted:
        raise order_error("empty_order", "Choisissez au moins un produit.")
    if len(wanted) > MAX_LINES or any(q > MAX_QTY for q in wanted.values()):
        raise order_error("order_too_big", "Commande trop grande : appelez la boutique.")
    return wanted


async def price_items(
    session: AsyncSession, shop: Shop, wanted: dict[uuid.UUID, int]
) -> list[dict[str, Any]]:
    """Lignes de la commande aux prix du jour (produits en stock seulement)."""
    products = {
        p.id: p
        for p in await session.scalars(
            select(Product).where(
                Product.shop_id == shop.id,
                Product.id.in_(wanted),
                Product.deleted_at.is_(None),
                Product.stock_qty > 0,
            )
        )
    }
    items: list[dict[str, Any]] = []
    for pid, qty in wanted.items():
        product = products.get(pid)
        if product is None:
            continue  # produit supprimé ou épuisé entre-temps
        price, original = unit_price(product, qty)
        items.append(
            {
                "product_id": str(pid),
                "name": product.name,
                "qty": qty,
                "unit_price": price,
                "original_price": original,
            }
        )
    if not items:
        raise order_error("unavailable", "Ces produits ne sont plus disponibles.")
    items.sort(key=lambda i: i["name"])
    return items


async def accepting_shop(session: AsyncSession, slug: str) -> Shop:
    shop = await session.scalar(
        select(Shop).where(Shop.slug == slug, Shop.is_public.is_(True), Shop.deleted_at.is_(None))
    )
    if shop is None:
        raise not_found("boutique")
    if not shop.accepts_orders:
        raise order_error("orders_closed", "Cette boutique ne prend pas de commandes en ligne.")
    return shop


async def place_order(session: AsyncSession, slug: str, data: OrderInput) -> ShopOrder:
    shop = await accepting_shop(session, slug)
    name = " ".join(data.name.split())[:60]
    if len(name) < 2:
        raise order_error("name_required", "Indiquez votre nom.")
    phone = normalize_customer_phone(data.phone)
    if phone is None:
        raise order_error("phone_invalid", "Numéro de téléphone invalide.")
    address = " ".join((data.address or "").split())[:160] or None
    if data.delivery and address is None:
        raise order_error("address_required", "Indiquez l'adresse de livraison.")
    note = (data.note or "").strip()[:300] or None
    wanted = check_quantities(data.quantities)

    # Verrou sur la boutique : numéros de commande sans doublon, limites fiables.
    await session.execute(select(Shop.id).where(Shop.id == shop.id).with_for_update())
    open_orders = select(func.count()).where(
        ShopOrder.shop_id == shop.id, ShopOrder.status.in_(OPEN)
    )
    if (await session.scalar(open_orders) or 0) >= MAX_OPEN:
        raise order_error("orders_full", "La boutique a trop de commandes en attente.")
    if (
        await session.scalar(open_orders.where(ShopOrder.customer_phone == phone)) or 0
    ) >= MAX_PER_PHONE:
        raise order_error(
            "too_many_orders", "Vous avez déjà des commandes en attente dans cette boutique."
        )

    items = await price_items(session, shop, wanted)
    number = (
        await session.scalar(
            select(func.coalesce(func.max(ShopOrder.number), 0)).where(ShopOrder.shop_id == shop.id)
        )
        or 0
    ) + 1
    order = ShopOrder(
        id=uuid.uuid4(),
        shop_id=shop.id,
        number=number,
        customer_name=name,
        customer_phone=phone,
        delivery=data.delivery,
        address=address if data.delivery else None,
        note=note,
        items=items,
        total=sum(i["qty"] * i["unit_price"] for i in items),
    )
    session.add(order)
    await session.flush()
    await _notify(session, shop, order)
    return order


async def _notify(session: AsyncSession, shop: Shop, order: ShopOrder) -> None:
    members = await session.scalars(select(ShopMember.user_id).where(ShopMember.shop_id == shop.id))
    count = sum(i["qty"] for i in order.items)
    total = f"{order.total:,}".replace(",", " ") + " F"
    message = PushMessage(
        title=f"Nouvelle commande n° {order.number}",
        body=f"{order.customer_name} · {count} article{'s' if count > 1 else ''} · {total}",
        data={"type": "shop_order", "shop_id": str(shop.id), "order_id": str(order.id)},
    )
    for user_id in {shop.owner_id, *members}:
        push.queue(session, user_id, message)


async def list_orders(session: AsyncSession, shop: Shop, *, done: bool) -> list[ShopOrder]:
    statuses = ("done", "cancelled") if done else OPEN
    result = await session.scalars(
        select(ShopOrder)
        .where(ShopOrder.shop_id == shop.id, ShopOrder.status.in_(statuses))
        .order_by(ShopOrder.created_at.desc())
        .limit(100)
    )
    return list(result)


# Passages permis : une commande terminée ou annulée ne bouge plus.
TRANSITIONS = {"new": {"ready", "done", "cancelled"}, "ready": {"new", "done", "cancelled"}}


async def update_order(
    session: AsyncSession,
    shop: Shop,
    order_id: uuid.UUID,
    status: str,
    sale_id: uuid.UUID | None,
) -> ShopOrder:
    order = await session.scalar(
        select(ShopOrder)
        .where(ShopOrder.id == order_id, ShopOrder.shop_id == shop.id)
        .with_for_update()
    )
    if order is None:
        raise not_found("commande")
    if status == order.status and (status != "done" or sale_id == order.sale_id):
        return order  # renvoi après une coupure : rien à faire
    if status not in TRANSITIONS.get(order.status, set()):
        raise AppError(
            409,
            "order_closed",
            "Cette commande est déjà terminée ou annulée.",
            {"status": order.status},
        )
    order.status = status
    if status == "done":
        order.sale_id = sale_id
        order.done_at = datetime.now(UTC)
    order.updated_at = datetime.now(UTC)
    await session.flush()
    return order
