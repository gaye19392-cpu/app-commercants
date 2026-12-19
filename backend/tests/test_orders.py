"""Commandes en ligne : le client commande depuis la page publique, la boutique la traite."""

import uuid
from typing import Any

import httpx
import pytest

from app.services import orders, push
from tests.helpers import change
from tests.helpers import push as sync_push
from tests.test_public import _merchant, _shop


async def _catalog(
    client: httpx.AsyncClient, **shop: Any
) -> tuple[uuid.UUID, str, dict[str, uuid.UUID]]:
    await client.post("/me/bootstrap")
    shop_id = await _shop(client, "Boutique Moussa", is_public=True, **shop)
    ids = {"riz": uuid.uuid4(), "huile": uuid.uuid4(), "the": uuid.uuid4()}
    await sync_push(
        client,
        shop_id,
        [
            change(
                "products",
                ids["riz"],
                name="Riz 5 kg",
                buy_price=2350,
                sell_price=2500,
                stock_qty=12,
                wholesale_price=2400,
                wholesale_min_qty=5,
            ),
            change(
                "products",
                ids["huile"],
                name="Huile 2 L",
                buy_price=3000,
                sell_price=3500,
                stock_qty=0,
            ),
            change(
                "products",
                ids["the"],
                name="Thé vert",
                buy_price=1100,
                sell_price=1500,
                stock_qty=20,
                promo_price=1350,
            ),
        ],
    )
    slug = (await client.get(f"/shops/{shop_id}")).json()["slug"]
    return shop_id, slug, ids


def _form(ids: dict[str, uuid.UUID], step: str, **qty: int) -> dict[str, str]:
    data = {"step": step} | {f"q-{ids[k]}": str(v) for k, v in qty.items()}
    if step == "send":
        data |= {"name": "Awa Ndiaye", "phone": "77 123 45 67", "delivery": "0"}
    return data


async def test_page_without_orders_keeps_whatsapp_buttons(
    client: httpx.AsyncClient, anon_client: httpx.AsyncClient
) -> None:
    _, slug, ids = await _catalog(client)
    html = (await anon_client.get(f"/s/{slug}")).text
    assert "Commander sur WhatsApp" in html and 'name="q-' not in html
    r = await anon_client.post(f"/s/{slug}/commande", data=_form(ids, "send", riz=1))
    assert r.status_code == 303  # la boutique ne prend pas de commandes : retour à sa page


async def test_customer_orders_and_shop_turns_it_into_a_sale(
    client: httpx.AsyncClient, anon_client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    sent: list[tuple[uuid.UUID, push.PushMessage]] = []
    monkeypatch.setattr(push, "queue", lambda _s, user, msg: sent.append((user, msg)))
    shop_id, slug, ids = await _catalog(client, accepts_orders=True)
    assert (await client.get(f"/shops/{shop_id}")).json()["accepts_orders"] is True

    page = await anon_client.get(f"/s/{slug}")
    assert f'name="q-{ids["riz"]}"' in page.text
    assert f'name="q-{ids["huile"]}"' not in page.text  # épuisé : pas de quantité
    assert "form-action 'self'" in page.headers["content-security-policy"]
    assert "<script" not in page.text

    # Récapitulatif : prix du serveur (prix de gros dès 5, promotion), rien d'enregistré.
    review = await anon_client.post(
        f"/s/{slug}/commande", data=_form(ids, "review", riz=5, the=2, huile=3)
    )
    assert review.status_code == 200, review.text
    assert "Huile" not in review.text
    assert "Envoyer la commande · 14\u202f700\u00a0F" in review.text  # 5 × 2 400 + 2 × 1 350
    assert (await client.get(f"/shops/{shop_id}/orders")).json() == []

    done = await anon_client.post(f"/s/{slug}/commande", data=_form(ids, "send", riz=5, the=2))
    assert done.status_code == 200, done.text
    assert "Commande n° 1" in done.text and "https://wa.me/221771234567?text=" in done.text
    assert done.headers["cache-control"] == "no-store"
    assert [m.title for _, m in sent] == ["Nouvelle commande n° 1"]
    assert sent[0][1].body == "Awa Ndiaye · 7 articles · 14 700 F"

    [order] = (await client.get(f"/shops/{shop_id}/orders")).json()
    assert order["customer_phone"] == "+221771234567" and order["status"] == "new"
    assert order["delivery"] is False and order["total"] == 14_700
    assert [
        (i["name"], i["qty"], i["unit_price"], i["original_price"]) for i in order["items"]
    ] == [
        ("Riz 5 kg", 5, 2400, 2500),
        ("Thé vert", 2, 1350, 1500),
    ]

    url = f"/shops/{shop_id}/orders/{order['id']}"
    assert (await client.patch(url, json={"status": "ready"})).json()["status"] == "ready"
    sale_id = str(uuid.uuid4())
    r = await client.patch(url, json={"status": "done", "sale_id": sale_id})
    assert r.json()["sale_id"] == sale_id and r.json()["done_at"]
    assert (await client.patch(url, json={"status": "done", "sale_id": sale_id})).status_code == 200
    r = await client.patch(url, json={"status": "cancelled"})
    assert r.status_code == 409 and r.json()["error"]["code"] == "order_closed"
    assert (await client.get(f"/shops/{shop_id}/orders")).json() == []
    assert len((await client.get(f"/shops/{shop_id}/orders?done=true")).json()) == 1

    # Numéro suivant ; la commande d'une autre boutique est introuvable.
    again = await anon_client.post(f"/s/{slug}/commande", data=_form(ids, "send", the=1))
    assert "Commande n° 2" in again.text


@pytest.mark.parametrize(
    ("form", "error"),
    [
        ({"phone": "12"}, "Numéro de téléphone invalide."),
        ({"name": " "}, "Indiquez votre nom."),
        ({"delivery": "1"}, "Indiquez l&#39;adresse de livraison."),
        ({"website": "http://spam"}, "Commande refusée."),
    ],
)
async def test_order_form_errors(
    client: httpx.AsyncClient,
    anon_client: httpx.AsyncClient,
    form: dict[str, str],
    error: str,
) -> None:
    shop_id, slug, ids = await _catalog(client, accepts_orders=True)
    r = await anon_client.post(f"/s/{slug}/commande", data=_form(ids, "send", riz=1) | form)
    assert r.status_code == 422 and error in r.text
    assert 'name="name"' in r.text  # le formulaire est réaffiché
    assert (await client.get(f"/shops/{shop_id}/orders")).json() == []


async def test_order_limits(client: httpx.AsyncClient, anon_client: httpx.AsyncClient) -> None:
    _, slug, ids = await _catalog(client, accepts_orders=True)
    empty = await anon_client.post(f"/s/{slug}/commande", data=_form(ids, "review"))
    assert "Choisissez au moins un produit." in empty.text
    sold_out = await anon_client.post(f"/s/{slug}/commande", data=_form(ids, "review", huile=1))
    assert "Ces produits ne sont plus disponibles." in sold_out.text
    huge = await anon_client.post(f"/s/{slug}/commande", data=_form(ids, "review", riz=5000))
    assert "Commande trop grande" in huge.text
    for _ in range(orders.MAX_PER_PHONE):
        r = await anon_client.post(f"/s/{slug}/commande", data=_form(ids, "send", riz=1))
        assert r.status_code == 200
    r = await anon_client.post(f"/s/{slug}/commande", data=_form(ids, "send", riz=1))
    assert "déjà des commandes en attente" in r.text


async def test_orders_are_private_to_the_shop(
    client: httpx.AsyncClient, anon_client: httpx.AsyncClient
) -> None:
    shop_id, slug, ids = await _catalog(client, accepts_orders=True)
    await anon_client.post(f"/s/{slug}/commande", data=_form(ids, "send", riz=1))
    other = await _merchant(anon_client)
    assert (await other.get(f"/shops/{shop_id}/orders")).status_code == 404


@pytest.mark.parametrize(
    ("raw", "phone"),
    [
        ("77 123 45 67", "+221771234567"),
        ("+221 77-123-45-67", "+221771234567"),
        ("00221771234567", "+221771234567"),
        ("221771234567", "+221771234567"),
        ("+33612345678", "+33612345678"),
        ("abc", None),
        ("1234", None),
    ],
)
def test_normalize_customer_phone(raw: str, phone: str | None) -> None:
    assert orders.normalize_customer_phone(raw) == phone
