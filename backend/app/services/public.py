"""Boutique en ligne (module 5) et annuaire (module 6).

Confidentialité :
- rien n'est public tant que le commerçant n'a pas activé « Boutique visible » ;
- la position est arrondie à environ 500 m à l'enregistrement, et la distance affichée est
  arrondie aux 100 m supérieurs : on ne peut jamais retrouver l'adresse exacte ;
- seuls le nom, l'activité, le quartier, le téléphone de la boutique, les produits, leurs prix
  de vente et leur disponibilité sont publiés (jamais les prix d'achat ni les quantités).
"""

import math
import uuid
from dataclasses import dataclass
from datetime import date

from sqlalchemy import func, literal, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import not_found
from app.models import Product, Shop
from app.services.debts import today_in_dakar

ACTIVITY_LABELS = {
    "food": "Alimentation",
    "clothing": "Vêtements",
    "tailoring": "Couture",
    "restaurant": "Restauration",
    "phones": "Téléphones",
    "services": "Services",
    "other": "Commerce",
}


@dataclass
class PublicProduct:
    name: str
    price: int
    available: bool
    wholesale_price: int | None = None
    wholesale_min_qty: int | None = None
    # Promotion en cours : price est le prix promo, regular_price le prix normal (barré).
    regular_price: int | None = None
    id: uuid.UUID | None = None  # pour le formulaire de commande


def promo_active(p: Product, today: date) -> bool:
    return (
        p.promo_price is not None
        and p.promo_price < p.sell_price
        and (p.promo_until is None or p.promo_until >= today)
    )


def public_product(p: Product, today: date) -> PublicProduct:
    promo = promo_active(p, today)
    return PublicProduct(
        p.name,
        p.promo_price if promo and p.promo_price is not None else p.sell_price,
        p.stock_qty > 0,
        p.wholesale_price,
        p.wholesale_min_qty,
        regular_price=p.sell_price if promo else None,
        id=p.id,
    )


@dataclass
class PublicShop:
    id: uuid.UUID
    name: str
    slug: str
    activity: str
    activity_label: str
    place: str | None
    phone: str | None
    products: list[PublicProduct]
    accepts_orders: bool = False


async def get_public_shop(session: AsyncSession, slug: str) -> PublicShop:
    shop = await session.scalar(
        select(Shop).where(Shop.slug == slug, Shop.is_public.is_(True), Shop.deleted_at.is_(None))
    )
    if shop is None or shop.slug is None:
        raise not_found("boutique")
    rows = await session.scalars(
        select(Product)
        .where(Product.shop_id == shop.id, Product.deleted_at.is_(None))
        .order_by((Product.stock_qty > 0).desc(), Product.name)  # disponibles d'abord
    )
    return PublicShop(
        id=shop.id,
        name=shop.name,
        slug=shop.slug,
        activity=shop.activity_type,
        activity_label=ACTIVITY_LABELS.get(shop.activity_type, "Commerce"),
        place=", ".join(p for p in (shop.zone, shop.city) if p) or None,
        phone=shop.phone,
        products=[public_product(p, today_in_dakar()) for p in rows],
        accepts_orders=shop.accepts_orders,
    )


def whatsapp_link(phone: str | None, text: str) -> str | None:
    if not phone:
        return None
    from urllib.parse import quote

    return f"https://wa.me/{''.join(c for c in phone if c.isdigit())}?text={quote(text)}"


def rounded_km(meters: float) -> float:
    """Arrondi aux 100 m supérieurs (jamais de distance précise)."""
    return math.ceil(max(meters, 1) / 100) / 10


@dataclass
class DirectoryEntry:
    name: str
    slug: str
    activity: str
    activity_label: str
    place: str | None
    distance_km: float
    phone: str | None


async def directory(
    session: AsyncSession,
    lat: float,
    lng: float,
    radius_km: float,
    activity: str | None,
    limit: int = 50,
) -> list[DirectoryEntry]:
    origin = func.ST_GeogFromText(literal(f"SRID=4326;POINT({lng:.6f} {lat:.6f})"))
    distance = func.ST_Distance(Shop.location, origin)
    query = (
        select(Shop, distance.label("meters"))
        .where(
            Shop.is_public.is_(True),
            Shop.deleted_at.is_(None),
            Shop.location.is_not(None),
            Shop.slug.is_not(None),
            func.ST_DWithin(Shop.location, origin, radius_km * 1000),
        )
        .order_by(distance)
        .limit(limit)
    )
    if activity:
        query = query.where(Shop.activity_type == activity)
    rows = await session.execute(query)
    return [
        DirectoryEntry(
            name=shop.name,
            slug=shop.slug,
            activity=shop.activity_type,
            activity_label=ACTIVITY_LABELS.get(shop.activity_type, "Commerce"),
            place=", ".join(p for p in (shop.zone, shop.city) if p) or None,
            distance_km=rounded_km(meters),
            phone=shop.phone,
        )
        for shop, meters in rows
    ]
