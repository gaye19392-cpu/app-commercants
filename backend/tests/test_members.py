"""Employés et rôles : invitation par code, droits du vendeur et du gérant, départ."""

import uuid
from collections.abc import AsyncIterator, Iterator
from datetime import UTC, datetime
from typing import Any

import httpx
import pytest
from sqlalchemy import update

from app.db.session import get_sessionmaker
from app.models import Subscription
from app.services import push as push_service
from tests.conftest import make_token
from tests.helpers import change, onboard, pull_all, push
from tests.test_push import Recorder, device

NOW = "2026-12-18T09:00:00Z"


@pytest.fixture
def recorder() -> Iterator[Recorder]:
    rec = Recorder()
    push_service.use_sender(rec)
    yield rec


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


async def test_only_owner_and_manager_give_discounts(
    client: httpx.AsyncClient, employee: httpx.AsyncClient
) -> None:
    shop = await onboard(client)
    await hire(client, employee, shop)
    sale: dict[str, Any] = {"total": 900, "payment_method": "cash", "sold_at": NOW}
    result = await push(
        employee,
        shop,
        [
            change("sales", **sale, discount=100),
            change("sales", **sale, discount=0),  # sans remise : accepté
        ],
    )
    assert [r["code"] for r in result["rejected"]] == ["forbidden_role"]
    assert len(result["accepted"]) == 1
    result = await push(client, shop, [change("sales", **sale, discount=100)])
    assert len(result["accepted"]) == 1


async def test_loyalty_card_settings_and_reward_given_by_a_seller(
    client: httpx.AsyncClient, employee: httpx.AsyncClient
) -> None:
    shop = await onboard(client)
    await hire(client, employee, shop)
    # Réglage du patron : 10 achats d'au moins 1 000 F = 1 000 F de remise.
    r = await client.patch(
        f"/shops/{shop}",
        json={"loyalty_every": 10, "loyalty_reward": 1000, "loyalty_min_amount": 1000},
    )
    assert r.status_code == 200
    seen = (await employee.get(f"/shops/{shop}")).json()
    assert (seen["loyalty_every"], seen["loyalty_reward"], seen["loyalty_min_amount"]) == (
        10,
        1000,
        1000,
    )
    # Les deux vont ensemble ; seul le patron règle la carte.
    assert (await client.patch(f"/shops/{shop}", json={"loyalty_every": 5})).status_code == 422
    assert (
        await employee.patch(f"/shops/{shop}", json={"loyalty_every": 2, "loyalty_reward": 9})
    ).status_code in (403, 404)

    sale: dict[str, Any] = {"total": 4000, "payment_method": "cash", "sold_at": NOW}
    result = await push(
        employee,
        shop,
        [
            change("sales", **sale, discount=1000, loyalty_reward=True),  # récompense : ok
            change("sales", **sale, discount=1500, loyalty_reward=True),  # plus que prévu
            change("sales", **sale, discount=1000),  # remise ordinaire
        ],
    )
    assert len(result["accepted"]) == 1
    assert [r["code"] for r in result["rejected"]] == ["forbidden_role"] * 2
    rows = [r["data"] for r in await pull_all(client, shop) if r["table"] == "sales"]
    assert [(r["discount"], r["loyalty_reward"]) for r in rows] == [(1000, True)]

    # Carte retirée : plus de récompense possible pour le vendeur.
    r = await client.patch(f"/shops/{shop}", json={"loyalty_every": None, "loyalty_reward": None})
    assert r.json()["loyalty_every"] is None
    result = await push(
        employee, shop, [change("sales", **sale, discount=1000, loyalty_reward=True)]
    )
    assert [r["code"] for r in result["rejected"]] == ["forbidden_role"]


async def test_seller_never_receives_costs_suppliers_or_tontine(
    client: httpx.AsyncClient, employee: httpx.AsyncClient
) -> None:
    shop = await onboard(client)
    rice, sale, wholesaler = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    await push(
        client,
        shop,
        [
            change("suppliers", wholesaler, name="Grossiste"),
            change(
                "products",
                rice,
                name="Riz",
                buy_price=2000,
                sell_price=2500,
                stock_qty=10,
                supplier_id=str(wholesaler),
            ),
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
        ],
    )
    await hire(client, employee, shop)
    rows = await pull_all(employee, shop)
    assert {r["table"] for r in rows} == {"products", "sales", "sale_items"}
    product = next(r for r in rows if r["table"] == "products")["data"]
    assert (product["buy_price"], product["supplier_id"]) == (0, None)
    assert next(r for r in rows if r["table"] == "sale_items")["data"]["unit_cost"] == 0
    # Le patron, lui, voit tout.
    owner = await pull_all(client, shop)
    product = next(r for r in owner if r["table"] == "products")["data"]
    assert (product["buy_price"], product["supplier_id"]) == (2000, str(wholesaler))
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


async def credit_sale(
    who: httpx.AsyncClient, shop: uuid.UUID, customer: uuid.UUID, amount: int
) -> None:
    sale = uuid.uuid4()
    r = await push(
        who,
        shop,
        [
            change("sales", sale, total=amount, payment_method="credit", sold_at=NOW),
            change("debts", customer_id=str(customer), sale_id=str(sale), amount_initial=amount),
        ],
    )
    assert r["rejected"] == [], r


async def test_big_credit_by_an_employee_notifies_the_owner(
    client: httpx.AsyncClient, employee: httpx.AsyncClient, recorder: Recorder
) -> None:
    shop = await onboard(client)
    owner_token = f"ExponentPushToken[{uuid.uuid4().hex[:10]}]"
    await device(client, owner_token)
    await device(employee, f"ExponentPushToken[{uuid.uuid4().hex[:10]}]")
    await hire(client, employee, shop)
    customer = uuid.uuid4()
    await push(client, shop, [change("customers", customer, name="Fatou Ndiaye")])

    # Pas de plafond : rien.
    await credit_sale(employee, shop, customer, 90_000)
    await push_service.wait_idle()
    assert recorder.sent == []

    # Le patron fixe 50 000 F ; l'employé le voit dans sa boutique (pour bloquer hors ligne).
    r = await client.patch(
        f"/shops/{shop}", json={"credit_limit": 50_000, "credit_limit_block": True}
    )
    assert r.status_code == 200 and r.json()["credit_limit"] == 50_000
    seen = (await employee.get(f"/shops/{shop}")).json()
    assert (seen["credit_limit"], seen["credit_limit_block"]) == (50_000, True)
    # Seul le patron change le plafond.
    assert (await employee.patch(f"/shops/{shop}", json={"credit_limit": 1})).status_code in (
        403,
        404,
    )

    await credit_sale(employee, shop, customer, 40_000)  # sous le plafond
    await credit_sale(client, shop, customer, 80_000)  # le patron lui-même
    await push_service.wait_idle()
    assert recorder.sent == []

    await credit_sale(employee, shop, customer, 75_000)
    await push_service.wait_idle()
    assert len(recorder.sent) == 1
    tokens, message = recorder.sent[0]
    assert tokens == [owner_token]
    assert message.title.startswith("Gros crédit")
    assert message.body == "Awa a fait un crédit de 75 000 F à Fatou Ndiaye (plafond 50 000 F)."
    assert message.data["type"] == "big_credit" and message.data["customer_id"] == str(customer)

    # Plafond retiré : plus d'alerte.
    r = await client.patch(f"/shops/{shop}", json={"credit_limit": None})
    assert r.json()["credit_limit"] is None and r.json()["credit_limit_block"] is True
    await credit_sale(employee, shop, customer, 99_000)
    await push_service.wait_idle()
    assert len(recorder.sent) == 1
