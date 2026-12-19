"""Pages publiques (sans connexion) : boutique en ligne et API de l'annuaire."""

import uuid
from pathlib import Path
from typing import Annotated, Any, Literal
from urllib.parse import parse_qs

from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.responses import HTMLResponse, RedirectResponse
from fastapi.templating import Jinja2Templates
from pydantic import BaseModel

from app.api.deps import SessionDep
from app.core.config import get_settings
from app.core.errors import AppError
from app.core.middleware import SecurityHeadersMiddleware
from app.core.rate_limit import rate_limit_ip
from app.models import Shop, TrustScore
from app.services import orders
from app.services.debts import DAKAR
from app.services.public import PublicProduct, directory, get_public_shop, whatsapp_link

settings = get_settings()
templates = Jinja2Templates(directory=Path(__file__).parents[1] / "templates")
limit = [Depends(rate_limit_ip(settings.rate_limit_public, "public"))]

pages = APIRouter(tags=["public"], dependencies=limit)
api = APIRouter(prefix="/api/v1", tags=["public"], dependencies=limit)


def fcfa(amount: int) -> str:
    return f"{amount:,}".replace(",", " ") + " F"


@pages.get(
    "/s/{slug}",
    response_class=HTMLResponse,
    summary="Page publique d'une boutique",
    include_in_schema=False,
)
async def shop_page(slug: str, request: Request, session: SessionDep) -> HTMLResponse:
    try:
        shop = await get_public_shop(session, slug)
    except AppError:
        return templates.TemplateResponse(request, "not_found.html", status_code=404)
    base = settings.public_base_url.rstrip("/")
    count = len(shop.products)
    place = f" · {shop.place}" if shop.place else ""
    plural = "s" if count > 1 else ""
    description = f"{shop.activity_label}{place} · {count} produit{plural}. Commandez sur WhatsApp."

    def product_link(p: PublicProduct) -> str | None:
        return whatsapp_link(
            shop.phone, f"Bonjour {shop.name}, je voudrais commander : {p.name} ({fcfa(p.price)})."
        )

    response = templates.TemplateResponse(
        request,
        "shop.html",
        {
            "shop": shop,
            "description": description,
            "url": f"{base}/s/{shop.slug}",
            "og_image": f"{base}/static/og-default.png",
            "order_link": whatsapp_link(
                shop.phone, f"Bonjour {shop.name}, je voudrais passer une commande."
            ),
            "product_link": product_link,
            "fcfa": fcfa,
        },
    )
    response.headers["Cache-Control"] = "public, max-age=300"
    if shop.accepts_orders:
        response.headers["Content-Security-Policy"] = ORDER_CSP
    return response


# Pages de commande : même politique stricte, mais le formulaire peut s'envoyer à ce site.
ORDER_CSP = SecurityHeadersMiddleware.CSP.replace("form-action 'none'", "form-action 'self'")
MAX_FORM_BYTES = 16_000


def _form_quantities(form: dict[str, str]) -> dict[uuid.UUID, int]:
    quantities: dict[uuid.UUID, int] = {}
    for key, value in form.items():
        if not key.startswith("q-"):
            continue
        try:
            pid, qty = uuid.UUID(key[2:]), int(value or 0)
        except ValueError:
            continue
        if qty > 0:
            quantities[pid] = qty
    return quantities


@pages.post(
    "/s/{slug}/commande",
    response_class=HTMLResponse,
    summary="Commande d'un client (récapitulatif, puis envoi)",
    include_in_schema=False,
    dependencies=[Depends(rate_limit_ip(settings.rate_limit_orders, "order"))],
)
async def order_page(slug: str, request: Request, session: SessionDep) -> Response:
    body = await request.body()
    if len(body) > MAX_FORM_BYTES:
        raise AppError(413, "payload_too_large", "Envoi trop volumineux.")
    form = {k: v[0] for k, v in parse_qs(body.decode("utf-8", "replace")).items()}
    try:
        shop = await orders.accepting_shop(session, slug)
    except AppError as exc:
        if exc.status_code == 404:
            return templates.TemplateResponse(request, "not_found.html", status_code=404)
        return RedirectResponse(f"/s/{slug}", status_code=303)
    data = orders.OrderInput(
        name=form.get("name", "")[:60],
        phone=form.get("phone", "")[:20],
        delivery=form.get("delivery") == "1",
        address=form.get("address", "")[:160],
        note=form.get("note", "")[:300],
        quantities=_form_quantities(form),
    )
    context: dict[str, Any] = {"shop": shop, "fcfa": fcfa, "form": data, "items": []}
    status = 200
    try:
        wanted = orders.check_quantities(data.quantities)
        items = await orders.price_items(session, shop, wanted)
        context |= {"items": items, "total": sum(i["qty"] * i["unit_price"] for i in items)}
        if form.get("step") == "send":
            if form.get("website"):  # champ caché rempli : robot
                raise orders.order_error("refused", "Commande refusée.")
            order = await orders.place_order(session, slug, data)
            await session.commit()
            lines = ", ".join(f"{i['qty']} × {i['name']}" for i in order.items)
            context |= {
                "order": order,
                "items": order.items,
                "total": order.total,
                "phone": order.customer_phone,
                "whatsapp": whatsapp_link(
                    shop.phone,
                    f"Bonjour {shop.name}, je viens d'envoyer la commande n° {order.number} "
                    f"({lines}, total {fcfa(order.total)}).",
                ),
            }
    except AppError as exc:
        context["error"] = exc.message
        status = 422
    response = templates.TemplateResponse(request, "order.html", context, status_code=status)
    response.headers["Cache-Control"] = "no-store"
    response.headers["Content-Security-Policy"] = ORDER_CSP
    return response


class PublicProductOut(BaseModel):
    name: str
    price: int
    available: bool
    wholesale_price: int | None = None
    wholesale_min_qty: int | None = None
    regular_price: int | None = None


class PublicShopOut(BaseModel):
    name: str
    slug: str
    activity: str
    activity_label: str
    place: str | None
    whatsapp_url: str | None
    url: str
    products: list[PublicProductOut]


@api.get("/public/shops/{slug}", response_model=PublicShopOut, summary="Boutique publique (JSON)")
async def public_shop(slug: str, session: SessionDep) -> PublicShopOut:
    shop = await get_public_shop(session, slug)
    return PublicShopOut(
        name=shop.name,
        slug=shop.slug,
        activity=shop.activity,
        activity_label=shop.activity_label,
        place=shop.place,
        whatsapp_url=whatsapp_link(
            shop.phone, f"Bonjour {shop.name}, je voudrais passer une commande."
        ),
        url=f"{settings.public_base_url.rstrip('/')}/s/{shop.slug}",
        products=[
            PublicProductOut(
                name=p.name,
                price=p.price,
                available=p.available,
                wholesale_price=p.wholesale_price,
                wholesale_min_qty=p.wholesale_min_qty,
                regular_price=p.regular_price,
            )
            for p in shop.products
        ],
    )


class DirectoryEntryOut(BaseModel):
    name: str
    activity: str
    activity_label: str
    place: str | None
    distance_km: float
    url: str
    whatsapp_url: str | None


Activity = Literal["food", "clothing", "tailoring", "restaurant", "phones", "services", "other"]


@api.get(
    "/directory", response_model=list[DirectoryEntryOut], summary="Commerçants proches (annuaire)"
)
async def search_directory(
    session: SessionDep,
    lat: Annotated[float, Query(ge=-90, le=90)],
    lng: Annotated[float, Query(ge=-180, le=180)],
    radius_km: Annotated[float, Query(gt=0, le=50)] = 5,
    activity: Activity | None = None,
) -> list[DirectoryEntryOut]:
    base = settings.public_base_url.rstrip("/")
    return [
        DirectoryEntryOut(
            name=e.name,
            activity=e.activity,
            activity_label=e.activity_label,
            place=e.place,
            distance_km=e.distance_km,
            url=f"{base}/s/{e.slug}",
            whatsapp_url=whatsapp_link(
                e.phone, f"Bonjour {e.name}, je vous ai trouvé dans l'annuaire."
            ),
        )
        for e in await directory(session, lat, lng, radius_km, activity)
    ]


@pages.get(
    "/v/{score_id}",
    response_class=HTMLResponse,
    summary="Vérifier un rapport de confiance",
    include_in_schema=False,
)
async def verify_trust_report(score_id: str, request: Request, session: SessionDep) -> HTMLResponse:
    """Page de vérification pour un organisme de microcrédit : visible UNIQUEMENT tant que le
    commerçant partage son rapport. Dès qu'il retire son accord, la page n'affiche plus rien."""
    row = None
    try:
        row = await session.get(TrustScore, uuid.UUID(score_id))
    except ValueError:
        row = None
    if row is None or not row.shared_with_consent:
        return templates.TemplateResponse(request, "not_shared.html", status_code=404)
    shop = await session.get(Shop, row.shop_id)
    response = templates.TemplateResponse(
        request,
        "verify.html",
        {
            "row": row,
            "shop": shop,
            "factors": row.factors["factors"],
            "date": row.computed_at.astimezone(DAKAR).strftime("%d/%m/%Y"),
        },
    )
    response.headers["Cache-Control"] = "no-store"
    return response
