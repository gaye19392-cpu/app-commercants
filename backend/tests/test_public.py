"""Phase 6 : boutique en ligne (page publique, Open Graph, WhatsApp) et annuaire."""

import uuid
from typing import Any

import httpx
import pytest

from tests.conftest import make_token
from tests.helpers import change, push


async def _shop(
    client: httpx.AsyncClient, name: str, activity: str = "food", **patch: Any
) -> uuid.UUID:
    shop_id = uuid.uuid4()
    r = await client.post(
        "/shops",
        json={
            "id": str(shop_id),
            "name": name,
            "activity_type": activity,
            "phone": "+221771234567",
        },
    )
    assert r.status_code == 201, r.text
    if patch:
        r = await client.patch(f"/shops/{shop_id}", json=patch)
        assert r.status_code == 200, r.text
    return shop_id


async def _merchant(anon_client: httpx.AsyncClient) -> httpx.AsyncClient:
    """Nouveau commerçant (chaque boutique de l'annuaire a son propre compte)."""
    client = httpx.AsyncClient(
        transport=anon_client._transport,  # noqa: SLF001
        base_url="http://test/api/v1",
        headers={"Authorization": f"Bearer {make_token()}"},
    )
    await client.post("/me/bootstrap")
    return client


async def test_shop_is_private_until_published(
    client: httpx.AsyncClient, anon_client: httpx.AsyncClient
) -> None:
    await client.post("/me/bootstrap")
    shop = await _shop(client, "Boutique Moussa", zone="Médina", city="Dakar")
    slug = (await client.get(f"/shops/{shop}")).json()["slug"]
    assert (await client.get(f"/shops/{shop}")).json()["public_url"] is None
    assert (await anon_client.get(f"/s/{slug}")).status_code == 404

    r = await client.patch(f"/shops/{shop}", json={"is_public": True})
    assert r.json()["public_url"] == f"http://localhost:8000/s/{slug}"
    assert (await anon_client.get(f"/s/{slug}")).status_code == 200


async def test_public_page_shows_catalog_without_private_data(
    client: httpx.AsyncClient, anon_client: httpx.AsyncClient
) -> None:
    await client.post("/me/bootstrap")
    shop = await _shop(client, "Boutique Moussa", is_public=True, zone="Médina", city="Dakar")
    await push(
        client,
        shop,
        [
            change(
                "products",
                name="Riz parfumé 5 kg",
                buy_price=2350,
                sell_price=2500,
                stock_qty=12,
                wholesale_price=2400,
                wholesale_min_qty=10,
            ),
            change(
                "products",
                name="Huile 2 L",
                buy_price=3000,
                sell_price=3500,
                stock_qty=0,
                promo_price=3200,  # promotion sans fin
            ),
            change(
                "products",
                name="<script>alert(1)</script>",
                buy_price=1,
                sell_price=999,
                stock_qty=1,
                promo_price=500,
                promo_until="2020-01-31",  # promotion terminée : prix normal
            ),
        ],
    )
    slug = (await client.get(f"/shops/{shop}")).json()["slug"]
    r = await anon_client.get(f"/s/{slug}")
    html = r.text
    assert r.headers["content-type"].startswith("text/html")
    assert r.headers["cache-control"] == "public, max-age=300"
    assert '<meta property="og:title" content="Boutique Moussa">' in html
    assert "Alimentation · Médina, Dakar · 3 produits" in html
    assert "Riz parfumé 5 kg" in html and "2 500 F" in html
    assert "Gros : 2\u202f400\u00a0F dès 10" in html  # espaces insécables
    assert "Rupture de stock" in html  # l'huile n'est plus disponible
    assert '3\u202f200\u00a0F <s class="was">3\u202f500\u00a0F</s>' in html
    assert html.count("Promo</span>") == 1
    assert "https://wa.me/221771234567?text=" in html
    assert "2350" not in html and "2 350" not in html  # jamais le prix d'achat
    assert "12 en stock" not in html  # jamais les quantités
    assert "<script>alert(1)</script>" not in html  # texte échappé
    assert len(r.content) < 15_000  # page légère pour les réseaux lents


async def test_public_json_and_og_image(
    client: httpx.AsyncClient, anon_client: httpx.AsyncClient
) -> None:
    await client.post("/me/bootstrap")
    shop = await _shop(client, "Chez Fatou", activity="tailoring", is_public=True)
    slug = (await client.get(f"/shops/{shop}")).json()["slug"]
    body = (await anon_client.get(f"/api/v1/public/shops/{slug}")).json()
    assert body["activity_label"] == "Couture" and body["products"] == []
    assert body["whatsapp_url"].startswith("https://wa.me/221771234567")
    img = await anon_client.get("/static/og-default.png")
    assert img.status_code == 200 and img.headers["content-type"] == "image/png"


PLATEAU = (14.6700, -17.4380)
MEDINA = (14.6850, -17.4500)  # ≈ 2 km du Plateau
PARCELLES = (14.7650, -17.4400)  # ≈ 10 km du Plateau


async def test_directory_by_distance_and_activity(anon_client: httpx.AsyncClient) -> None:
    shops = [
        ("Épicerie Plateau", "food", PLATEAU, True),
        ("Épicerie Médina", "food", MEDINA, True),
        ("Couture Médina", "tailoring", MEDINA, True),
        ("Épicerie Parcelles", "food", PARCELLES, True),
        ("Boutique cachée", "food", PLATEAU, False),
    ]
    for name, activity, (lat, lng), public in shops:
        merchant = await _merchant(anon_client)
        await _shop(merchant, name, activity, is_public=public, latitude=lat, longitude=lng)
        await merchant.aclose()

    params = {"lat": PLATEAU[0], "lng": PLATEAU[1], "radius_km": 5}
    found = (await anon_client.get("/api/v1/directory", params=params)).json()
    names = [s["name"] for s in found if s["name"] in {n for n, *_ in shops}]
    assert names[0] == "Épicerie Plateau"
    assert set(names) == {"Épicerie Plateau", "Épicerie Médina", "Couture Médina"}
    assert "Boutique cachée" not in names and "Épicerie Parcelles" not in names
    medina = next(s for s in found if s["name"] == "Épicerie Médina")
    assert 1.0 <= medina["distance_km"] <= 3.0
    assert medina["distance_km"] == round(medina["distance_km"], 1)
    assert medina["url"].startswith("http://localhost:8000/s/")

    only_tailors = (
        await anon_client.get("/api/v1/directory", params=params | {"activity": "tailoring"})
    ).json()
    assert [s["name"] for s in only_tailors if s["name"] in {n for n, *_ in shops}] == [
        "Couture Médina"
    ]

    wide = (await anon_client.get("/api/v1/directory", params=params | {"radius_km": 15})).json()
    assert "Épicerie Parcelles" in [s["name"] for s in wide]


@pytest.mark.parametrize(
    "params", [{"lat": 99, "lng": 0}, {"lat": 14.6, "lng": -17.4, "radius_km": 500}]
)
async def test_directory_validates_inputs(
    anon_client: httpx.AsyncClient, params: dict[str, float]
) -> None:
    assert (await anon_client.get("/api/v1/directory", params=params)).status_code == 422
