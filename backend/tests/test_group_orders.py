"""Achats groupés entre commerçants."""

import uuid
from datetime import UTC, datetime, timedelta

import httpx

from tests.conftest import make_token

TODAY = datetime.now(UTC).date()


async def _merchant(
    anon_client: httpx.AsyncClient, name: str
) -> tuple[httpx.AsyncClient, uuid.UUID]:
    c = httpx.AsyncClient(
        transport=anon_client._transport,
        base_url="http://test/api/v1",
        headers={"Authorization": f"Bearer {make_token()}"},
    )  # noqa: SLF001
    await c.post("/me/bootstrap")
    shop = uuid.uuid4()
    await c.post(
        "/shops",
        json={
            "id": str(shop),
            "name": name,
            "activity_type": "food",
            "zone": "Médina",
            "city": "Dakar",
            "phone": "+221771234567",
        },
    )
    return c, shop


def _order(**kw: object) -> dict[str, object]:
    return {
        "id": str(uuid.uuid4()),
        "product_label": "Sac de riz 50 kg",
        "target_price": 18000,
        "target_qty": 20,
        "deadline": str(TODAY + timedelta(days=10)),
        "my_qty": 5,
    } | kw


async def test_group_order_lifecycle(anon_client: httpx.AsyncClient) -> None:
    moussa, s_moussa = await _merchant(anon_client, "Boutique Moussa")
    awa, s_awa = await _merchant(anon_client, "Chez Awa")
    order = _order()

    created = (
        await moussa.post("/group-orders", params={"shop_id": str(s_moussa)}, json=order)
    ).json()
    mine = next(o for o in created if o["id"] == order["id"])
    assert (mine["joined_qty"], mine["participants"], mine["status"], mine["is_organizer"]) == (
        5,
        1,
        "open",
        True,
    )
    assert mine["organizer_whatsapp"] is None  # pas de lien vers soi-même

    # Awa voit l'achat groupé, avec le WhatsApp de l'organisateur, et rejoint pour 15 sacs.
    seen = next(
        o
        for o in (await awa.get("/group-orders", params={"shop_id": str(s_awa)})).json()
        if o["id"] == order["id"]
    )
    assert seen["organizer_name"] == "Boutique Moussa" and seen["organizer_whatsapp"].startswith(
        "https://wa.me/221771234567"
    )
    joined = (
        await awa.put(
            f"/group-orders/{order['id']}/participation",
            params={"shop_id": str(s_awa)},
            json={"qty": 15},
        )
    ).json()
    o = next(x for x in joined if x["id"] == order["id"])
    assert (o["joined_qty"], o["participants"], o["my_qty"], o["status"]) == (20, 2, 15, "reached")

    # Changer sa quantité, puis se retirer.
    await awa.put(
        f"/group-orders/{order['id']}/participation",
        params={"shop_id": str(s_awa)},
        json={"qty": 3},
    )
    left = (
        await awa.put(
            f"/group-orders/{order['id']}/participation",
            params={"shop_id": str(s_awa)},
            json={"qty": 0},
        )
    ).json()
    o = next(x for x in left if x["id"] == order["id"])
    assert (o["joined_qty"], o["my_qty"], o["status"]) == (5, 0, "open")

    # Seul l'organisateur peut annuler ; ensuite plus personne ne peut rejoindre.
    assert (
        await awa.delete(f"/group-orders/{order['id']}", params={"shop_id": str(s_awa)})
    ).status_code == 404
    await moussa.delete(f"/group-orders/{order['id']}", params={"shop_id": str(s_moussa)})
    r = await awa.put(
        f"/group-orders/{order['id']}/participation",
        params={"shop_id": str(s_awa)},
        json={"qty": 2},
    )
    assert r.status_code == 409 and r.json()["error"]["code"] == "group_order_closed"
    assert order["id"] not in [
        x["id"] for x in (await awa.get("/group-orders", params={"shop_id": str(s_awa)})).json()
    ]
    await moussa.aclose()
    await awa.aclose()


async def test_create_is_idempotent_and_deadline_is_checked(anon_client: httpx.AsyncClient) -> None:
    c, shop = await _merchant(anon_client, "Boutique")
    order = _order()
    await c.post("/group-orders", params={"shop_id": str(shop)}, json=order)
    again = (await c.post("/group-orders", params={"shop_id": str(shop)}, json=order)).json()
    assert len([o for o in again if o["id"] == order["id"]]) == 1
    for bad in (str(TODAY - timedelta(days=1)), str(TODAY + timedelta(days=90))):
        r = await c.post("/group-orders", params={"shop_id": str(shop)}, json=_order(deadline=bad))
        assert r.status_code == 422
    await c.aclose()
