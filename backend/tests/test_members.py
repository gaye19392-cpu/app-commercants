"""Employés et rôles : invitation par code, droits du vendeur et du gérant, départ."""

import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from typing import Any

import httpx
import pytest
from sqlalchemy import update

from app.db.session import get_sessionmaker
from app.models import Subscription
from tests.conftest import make_token
from tests.helpers import change, onboard, pull_all, push

NOW = "2026-12-18T09:00:00Z"


@pytest.fixture
async def employee(app: Any) -> AsyncIterator[httpx.AsyncClient]:
    """Un autre compte : l'employé, sur son propre téléphone."""
    transport = httpx.ASGITransport(app=app)
    headers = {"Authorization": f"Bearer {make_token(uuid.uuid4())}"}
    async with httpx.AsyncClient(
        transport=transport, base_url="http://test/api/v1", headers=headers
    ) as c:
        r = await c.post("/me/bootstrap")
        assert r.status_code == 201, r.text
        yield c


async def invite(
    owner: httpx.AsyncClient, shop: uuid.UUID, role: str = "seller", name: str = "Awa"
) -> dict[str, Any]:
    await owner.post("/me/subscription/trial")  # l'équipe fait partie du premium (409 ensuite)
    r = await owner.post(f"/shops/{shop}/invites", json={"name": name, "role": role})
    assert r.status_code == 201, r.text
    return r.json()  # type: ignore[no-any-return]


async def hire(
    owner: httpx.AsyncClient, employee: httpx.AsyncClient, shop: uuid.UUID, role: str = "seller"
) -> str:
    code = (await invite(owner, shop, role))["code"]
    r = await employee.post("/invites/join", json={"code": code.lower()})  # tapé en minuscules
    assert r.status_code == 200, r.text
    assert r.json()["role"] == role
    me = (await employee.post("/me/bootstrap")).json()
    return str(me["user"]["id"])


async def test_invite_then_join_with_the_code(
    client: httpx.AsyncClient, employee: httpx.AsyncClient
) -> None:
    shop = await onboard(client)
    inv = await invite(client, shop)
    assert len(inv["code"]) == 6 and inv["code"].isalnum() and inv["code"].isupper()
    assert not set(inv["code"]) & set("01ILO")  # se dicte sans confusion

    listed = (await client.get(f"/shops/{shop}/members")).json()
    assert [i["code"] for i in listed["invites"]] == [inv["code"]] and listed["members"] == []

    r = await employee.post("/invites/join", json={"code": inv["code"]})
    assert r.status_code == 200 and r.json()["id"] == str(shop) and r.json()["role"] == "seller"

    # La boutique apparaît chez l'employé, avec son rôle ; chez le patron, il est propriétaire.
    boot = (await employee.post("/me/bootstrap")).json()
    assert [(s["id"], s["role"]) for s in boot["shops"]] == [(str(shop), "seller")]
    assert [s["role"] for s in (await client.get("/shops")).json()] == ["owner"]

    listed = (await client.get(f"/shops/{shop}/members")).json()
    assert listed["invites"] == []
    assert [(m["name"], m["role"]) for m in listed["members"]] == [("Awa", "seller")]

    # Un code ne sert qu'une fois.
    again = await employee.post("/invites/join", json={"code": inv["code"]})
    assert again.status_code == 404 and again.json()["error"]["code"] == "invite_invalid"


async def test_unknown_code_and_owner_joining_own_shop(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    r = await client.post("/invites/join", json={"code": "ZZZZZZ"})
    assert r.status_code == 404 and r.json()["error"]["code"] == "invite_invalid"
    code = (await invite(client, shop))["code"]
    r = await client.post("/invites/join", json={"code": code})
    assert r.status_code == 409 and r.json()["error"]["code"] == "already_member"


async def test_seller_sells_but_cannot_cancel_or_touch_stock(
    client: httpx.AsyncClient, employee: httpx.AsyncClient
) -> None:
    shop = await onboard(client)
    rice = uuid.uuid4()
    await push(
        client,
        shop,
        [change("products", rice, name="Riz", buy_price=2000, sell_price=2500, stock_qty=10)],
    )
    seller_id = await hire(client, employee, shop)

    sale, customer = uuid.uuid4(), uuid.uuid4()
    result = await push(
        employee,
        shop,
        [
            change("sales", sale, total=5000, payment_method="cash", sold_at=NOW),
            # Le vendeur ne connaît pas le prix d'achat : son téléphone envoie 0.
            change(
                "sale_items",
                sale_id=str(sale),
                product_id=str(rice),
                label="Riz",
                qty=2,
                unit_price=2500,
                unit_cost=0,
            ),
            change("customers", customer, name="Fatou"),
            change("expenses", amount=500, category="transport", wallet="business", spent_at=NOW),
            change("products", rice, sell_price=100, fields=["sell_price"]),
            change("products", name="Nouveau", sell_price=100, stock_qty=1),
            change(
                "sales",
                total=5000,
                payment_method="cash",
                sold_at=NOW,
                reverses_id=str(sale),
            ),
            change("customers", customer, op="delete"),
            change("suppliers", name="Grossiste"),
            change(
                "stock_movements",
                product_id=str(rice),
                kind="loss",
                reason="damaged",
                qty_delta=-1,
                qty_before=8,
                moved_at=NOW,
            ),
        ],
    )
    assert len(result["accepted"]) == 4
    assert {r["code"] for r in result["rejected"]} == {"forbidden_role"}
    assert len(result["rejected"]) == 6

    owner_rows = await pull_all(client, shop)
    sale_row = next(r for r in owner_rows if r["table"] == "sales")["data"]
    assert sale_row["created_by"] == seller_id  # qui a vendu
    item = next(r for r in owner_rows if r["table"] == "sale_items")["data"]
    assert item["unit_cost"] == 2000  # coût repris du produit : le bénéfice reste juste
    product = next(r for r in owner_rows if r["table"] == "products")["data"]
    assert product["sell_price"] == 2500 and product["stock_qty"] == 8


async def test_seller_never_receives_costs_suppliers_or_tontine(
    client: httpx.AsyncClient, employee: httpx.AsyncClient
) -> None:
    shop = await onboard(client)
    rice, sale = uuid.uuid4(), uuid.uuid4()
    await push(
        client,
        shop,
        [
            change("products", rice, name="Riz", buy_price=2000, sell_price=2500, stock_qty=10),
            change("sales", sale, total=2500, payment_method="cash", sold_at=NOW),
            change(
                "sale_items",
                sale_id=str(sale),
                product_id=str(rice),
                label="Riz",
                qty=1,
                unit_price=2500,
                unit_cost=2000,
            ),
            change("suppliers", name="Grossiste"),
        ],
    )
    await hire(client, employee, shop)
    rows = await pull_all(employee, shop)
    assert {r["table"] for r in rows} == {"products", "sales", "sale_items"}
    assert next(r for r in rows if r["table"] == "products")["data"]["buy_price"] == 0
    assert next(r for r in rows if r["table"] == "sale_items")["data"]["unit_cost"] == 0
    # Le patron, lui, voit tout.
    owner = await pull_all(client, shop)
    assert next(r for r in owner if r["table"] == "products")["data"]["buy_price"] == 2000
    assert "suppliers" in {r["table"] for r in owner}


async def test_manager_runs_the_shop_but_not_the_staff(
    client: httpx.AsyncClient, employee: httpx.AsyncClient
) -> None:
    shop = await onboard(client)
    await hire(client, employee, shop, role="manager")
    sale = uuid.uuid4()
    result = await push(
        employee,
        shop,
        [
            change("products", name="Riz", buy_price=2000, sell_price=2500, stock_qty=5),
            change("sales", sale, total=1000, payment_method="cash", sold_at=NOW),
            change("sales", total=1000, payment_method="cash", sold_at=NOW, reverses_id=str(sale)),
        ],
    )
    assert result["rejected"] == []
    summary = await employee.get(
        "/reports/summary",
        params={"shop_id": str(shop)},
    )
    assert summary.status_code == 200, summary.text
    # Les employés et le profil de la boutique restent au patron.
    assert (await employee.get(f"/shops/{shop}/members")).status_code == 404
    assert (
        await employee.post(f"/shops/{shop}/invites", json={"name": "X", "role": "seller"})
    ).status_code == 404
    assert (await employee.patch(f"/shops/{shop}", json={"name": "Pirate"})).status_code == 404
    assert (await employee.get(f"/shops/{shop}")).json()["role"] == "manager"


async def test_seller_has_no_reports(
    client: httpx.AsyncClient, employee: httpx.AsyncClient
) -> None:
    shop = await onboard(client)
    await hire(client, employee, shop)
    r = await employee.get(
        "/reports/summary",
        params={"shop_id": str(shop)},
    )
    assert r.status_code == 403 and r.json()["error"]["code"] == "forbidden_role"


async def test_change_role_then_remove(
    client: httpx.AsyncClient, employee: httpx.AsyncClient
) -> None:
    shop = await onboard(client)
    seller_id = await hire(client, employee, shop)
    r = await client.patch(f"/shops/{shop}/members/{seller_id}", json={"role": "manager"})
    assert r.status_code == 200 and r.json()["role"] == "manager"
    assert (await employee.get(f"/shops/{shop}")).json()["role"] == "manager"

    assert (await client.delete(f"/shops/{shop}/members/{seller_id}")).status_code == 204
    r = await employee.get("/sync/pull", params={"shop_id": str(shop)})
    assert r.status_code == 404
    assert (await employee.get("/shops")).json() == []


async def test_employee_can_leave_but_not_remove_others(
    client: httpx.AsyncClient, employee: httpx.AsyncClient, app: Any
) -> None:
    shop = await onboard(client)
    me = await hire(client, employee, shop)
    owner_id = (await client.post("/me/bootstrap")).json()["user"]["id"]
    # Retirer le patron (ou un autre) : refusé, sans révéler quoi que ce soit.
    assert (await employee.delete(f"/shops/{shop}/members/{owner_id}")).status_code == 404
    assert (await employee.delete(f"/shops/{shop}/members/{me}")).status_code == 204
    assert (await employee.get("/shops")).json() == []


async def test_invites_are_limited_and_can_be_cancelled(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    first = await invite(client, shop)
    for i in range(9):
        await invite(client, shop, name=f"E{i}")
    r = await client.post(f"/shops/{shop}/invites", json={"name": "Trop", "role": "seller"})
    assert r.status_code == 409 and r.json()["error"]["code"] == "too_many_members"
    assert (await client.delete(f"/shops/{shop}/invites/{first['id']}")).status_code == 204
    assert (
        await client.post(f"/shops/{shop}/invites", json={"name": "Ok", "role": "seller"})
    ).status_code == 201


async def test_employee_keeps_a_free_shop_of_their_own(
    client: httpx.AsyncClient, employee: httpx.AsyncClient
) -> None:
    shop = await onboard(client)
    await hire(client, employee, shop)
    own = uuid.uuid4()
    r = await employee.post(
        "/shops", json={"id": str(own), "name": "Ma boutique à moi", "activity_type": "food"}
    )
    assert r.status_code == 201, r.text
    roles = {s["id"]: s["role"] for s in (await employee.get("/shops")).json()}
    assert roles == {str(own): "owner", str(shop): "seller"}


async def test_staff_is_premium(client: httpx.AsyncClient, employee: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    # Formule gratuite : pas d'invitation.
    r = await client.post(f"/shops/{shop}/invites", json={"name": "Awa", "role": "seller"})
    assert r.status_code == 403 and r.json()["error"] == {
        "code": "premium_required",
        "message": r.json()["error"]["message"],
        "details": {"feature": "staff"},
    }
    await hire(client, employee, shop)
    code = (await invite(client, shop, name="Fatou"))["code"]
    await pull_all(employee, shop)  # 200 tant que le patron est premium

    # L'abonnement du patron s'arrête : l'employé est suspendu, le patron continue.
    async with get_sessionmaker()() as session:
        await session.execute(
            update(Subscription).values(current_period_end=datetime(2026, 1, 1, tzinfo=UTC))
        )
        await session.commit()
    r = await employee.get(f"/sync/pull?shop_id={shop}&cursor=0")
    assert r.status_code == 403 and r.json()["error"]["code"] == "premium_required"
    assert (await client.get(f"/sync/pull?shop_id={shop}&cursor=0")).status_code == 200
    third = await employee.post("/invites/join", json={"code": code})
    assert third.status_code == 403 and third.json()["error"]["code"] == "premium_required"
    # Il garde la boutique dans sa liste, et peut toujours la quitter.
    assert [s["role"] for s in (await employee.get("/shops")).json()] == ["seller"]
    me = (await employee.post("/me/bootstrap")).json()["user"]["id"]
    assert (await employee.delete(f"/shops/{shop}/members/{me}")).status_code == 204
