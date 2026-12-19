"""Logique métier des comptes et boutiques."""

import re
import secrets
import unicodedata
import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppError
from app.core.security import AuthClaims
from app.models import AuditLog, Shop, ShopMember, User
from app.schemas.account import ShopCreate, ShopOut, ShopUpdate, UserOut

# Arrondi de la position à 0,005° (≈ 550 m) : jamais la position exacte du commerce.
LOCATION_PRECISION = 0.005


def user_out(user: User) -> UserOut:
    out = UserOut.model_validate(user)
    out.consent_required = user.consent_version != get_settings().consent_version
    return out


async def audit(
    session: AsyncSession, user_id: uuid.UUID | None, action: str, **details: Any
) -> None:
    session.add(AuditLog(user_id=user_id, action=action, details=details))


async def bootstrap_user(session: AsyncSession, claims: AuthClaims) -> tuple[User, bool]:
    """Crée le profil à la première connexion, puis le met à jour à chaque connexion.

    Idempotent et sans risque en cas d'appels simultanés (INSERT ... ON CONFLICT).
    """
    stmt = (
        insert(User)
        .values(
            id=uuid.uuid4(),
            auth_user_id=claims.auth_user_id,
            email=claims.email,
            phone=claims.phone,
            full_name=claims.full_name,
            avatar_url=claims.avatar_url,
            auth_providers=claims.providers,
        )
        .on_conflict_do_nothing(index_elements=[User.auth_user_id])
        .returning(User.id)
    )
    created_id = await session.scalar(stmt)
    user = await session.scalar(select(User).where(User.auth_user_id == claims.auth_user_id))
    assert user is not None
    created = created_id is not None

    if not created:
        # Méthodes de connexion liées entre-temps (ex. Google ajouté à un compte téléphone).
        providers = sorted(set(user.auth_providers) | set(claims.providers))
        if providers != user.auth_providers:
            await audit(session, user.id, "provider_linked", providers=providers)
            user.auth_providers = providers
        user.email = claims.email or user.email
        user.phone = claims.phone or user.phone
        user.avatar_url = user.avatar_url or claims.avatar_url
        user.full_name = user.full_name or claims.full_name
        user.deleted_at = None
    await audit(
        session, user.id, "account_created" if created else "sign_in", providers=claims.providers
    )
    return user, created


def _point(lat: float | None, lng: float | None) -> str | None:
    if lat is None or lng is None:
        return None
    lat = round(round(lat / LOCATION_PRECISION) * LOCATION_PRECISION, 4)
    lng = round(round(lng / LOCATION_PRECISION) * LOCATION_PRECISION, 4)
    return f"SRID=4326;POINT({lng} {lat})"


def public_url(shop: Shop) -> str | None:
    if not shop.is_public or not shop.slug:
        return None
    return f"{get_settings().public_base_url.rstrip('/')}/s/{shop.slug}"


def make_slug(name: str) -> str:
    ascii_name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    base = re.sub(r"[^a-z0-9]+", "-", ascii_name.lower()).strip("-")[:40] or "boutique"
    return f"{base}-{secrets.token_hex(3)}"


async def shops_out(
    session: AsyncSession, shops: list[Shop], user: User | None = None
) -> list[ShopOut]:
    """`user` donné : chaque boutique dit le rôle de cette personne (propriétaire, employé)."""
    if not shops:
        return []
    roles: dict[uuid.UUID, str] = {}
    if user is not None:
        rows_roles = await session.execute(
            select(ShopMember.shop_id, ShopMember.role).where(
                ShopMember.user_id == user.id, ShopMember.shop_id.in_([s.id for s in shops])
            )
        )
        roles = {shop_id: role for shop_id, role in rows_roles.all()}
    rows = await session.execute(
        select(
            Shop.id,
            func.ST_Y(func.geometry(Shop.location)),
            func.ST_X(func.geometry(Shop.location)),
        ).where(Shop.id.in_([s.id for s in shops]))
    )
    coords = {row[0]: (row[1], row[2]) for row in rows}
    return [
        ShopOut(
            id=s.id,
            name=s.name,
            activity_type=s.activity_type,
            zone=s.zone,
            city=s.city,
            phone=s.phone,
            address=s.address,
            email=s.email,
            ninea=s.ninea,
            rccm=s.rccm,
            logo=s.logo,
            credit_limit=s.credit_limit,
            credit_limit_block=s.credit_limit_block,
            loyalty_every=s.loyalty_every,
            loyalty_reward=s.loyalty_reward,
            loyalty_min_amount=s.loyalty_min_amount,
            accepts_orders=s.accepts_orders,
            employees_count=s.employees_count,
            is_public=s.is_public,
            slug=s.slug,
            currency=s.currency,
            version=s.version,
            latitude=coords.get(s.id, (None, None))[0],
            longitude=coords.get(s.id, (None, None))[1],
            public_url=public_url(s),
            created_at=s.created_at,
            updated_at=s.updated_at,
            role="owner" if user is None or s.owner_id == user.id else roles.get(s.id, "seller"),
        )
        for s in shops
    ]


async def list_shops(session: AsyncSession, user: User) -> list[Shop]:
    """Mes boutiques, puis celles où je suis employé."""
    mine = select(ShopMember.shop_id).where(ShopMember.user_id == user.id)
    result = await session.scalars(
        select(Shop)
        .where((Shop.owner_id == user.id) | Shop.id.in_(mine), Shop.deleted_at.is_(None))
        .order_by((Shop.owner_id != user.id), Shop.created_at)
    )
    return list(result)


async def create_shop(session: AsyncSession, user: User, data: ShopCreate) -> tuple[Shop, bool]:
    """Création idempotente : un UUID renvoyé après une coupure ne crée qu'une boutique."""
    existing = await session.get(Shop, data.id)
    if existing is not None:
        if existing.owner_id != user.id or existing.deleted_at is not None:
            raise AppError(409, "id_conflict", "Cet identifiant de boutique est déjà utilisé.")
        return existing, False
    # Formule gratuite : une boutique. Les suivantes demandent le premium.
    owned = await session.scalar(
        select(func.count())
        .select_from(Shop)
        .where(Shop.owner_id == user.id, Shop.deleted_at.is_(None))
    )
    if owned:
        from app.services import subscriptions  # import local : évite un cycle

        if not (await subscriptions.plan_of(session, user.id)).is_premium:
            raise subscriptions.premium_required("multi_shop")
    shop = Shop(
        id=data.id,
        owner_id=user.id,
        name=data.name,
        activity_type=data.activity_type,
        zone=data.zone,
        city=data.city,
        phone=data.phone or user.phone,
        address=data.address,
        email=data.email,
        ninea=data.ninea,
        rccm=data.rccm,
        logo=data.logo,
        employees_count=data.employees_count or 0,
        is_public=bool(data.is_public),
        slug=make_slug(data.name),
        location=_point(data.latitude, data.longitude),
    )
    session.add(shop)
    await session.flush()
    await audit(session, user.id, "shop_created", shop_id=str(shop.id))
    return shop, True


async def update_shop(session: AsyncSession, shop: Shop, data: ShopUpdate) -> Shop:
    changes = data.model_dump(exclude_unset=True)
    lat, lng = changes.pop("latitude", None), changes.pop("longitude", None)
    if "latitude" in data.model_fields_set or "longitude" in data.model_fields_set:
        shop.location = _point(lat, lng)
    for key, value in changes.items():
        if value is None and key in (
            "name",
            "activity_type",
            "is_public",
            "employees_count",
            "credit_limit_block",
            "loyalty_min_amount",
            "accepts_orders",
        ):
            continue  # champs obligatoires : None ignoré
        setattr(shop, key, value)
    shop.version += 1
    shop.updated_at = datetime.now(UTC)
    await session.flush()
    return shop
