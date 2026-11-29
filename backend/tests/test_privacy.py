"""Export complet et suppression du compte (avec écritures annulées et paiements)."""

import uuid

import httpx
import psycopg

from tests.helpers import change, onboard, push

NOW = "2026-11-28T09:00:00Z"


async def _seed(client: httpx.AsyncClient) -> uuid.UUID:
    shop = await onboard(client)
    sale, customer, debt, payment = (uuid.uuid4() for _ in range(4))
    result = await push(
        client,
        shop,
        [
            change("products", name="Riz", sell_price=500, stock_qty=10),
            change("sales", sale, total=2500, payment_method="cash", sold_at=NOW),
            change("sales", total=2500, payment_method="cash", sold_at=NOW, reverses_id=str(sale)),
            change("customers", customer, name="Awa"),
            change(
                "debts", debt, customer_id=str(customer), amount_initial=5000, due_date="2026-12-05"
            ),
            change("payments", payment, debt_id=str(debt), amount=1000, method="wave", paid_at=NOW),
            change("receipts", sale_id=str(sale), number="0001"),
        ],
    )
    assert not result["rejected"], result["rejected"]
    return shop


async def test_export_contains_everything(client: httpx.AsyncClient) -> None:
    shop = await _seed(client)
    r = await client.get("/me/export")
    assert r.status_code == 200
    assert "attachment" in r.headers["content-disposition"]
    body = r.json()
    assert body["format"] == "mon-commerce-export/1"
    exported = body["shops"][0]
    assert exported["shop"]["id"] == str(shop)
    assert len(exported["sales"]) == 2
    assert exported["debts"][0]["amount_remaining"] == 4000
    assert exported["payments"][0]["method"] == "wave"
    assert "location" not in exported["shop"]


async def test_delete_requires_confirmation_and_erases_all(
    client: httpx.AsyncClient, conn: psycopg.Connection
) -> None:
    shop = await _seed(client)
    r = await client.request("DELETE", "/me", json={"confirm": "oui"})
    assert r.status_code == 422

    r = await client.request("DELETE", "/me", json={"confirm": "SUPPRIMER"})
    assert r.status_code == 200
    # Pas de clé service_role dans les tests : le compte de connexion n'est pas touché.
    assert r.json() == {"deleted": True, "auth_deleted": False}

    for table in ("shops", "sales", "debts", "payments", "customers", "products", "receipts"):
        column = "id" if table == "shops" else "shop_id"
        query = f"SELECT count(*) FROM {table} WHERE {column} = %s"  # noqa: S608 - noms fixes
        n = conn.execute(query, (shop,)).fetchone()
        assert n == (0,), table
    actions = [a for (a,) in conn.execute("SELECT action FROM audit_log ORDER BY id").fetchall()]
    assert "account_deleted" in actions

    # Le profil n'existe plus : une nouvelle connexion repart de zéro.
    assert (await client.get("/me")).status_code == 409
    boot = await client.post("/me/bootstrap")
    assert boot.status_code == 201 and boot.json()["shops"] == []


async def test_export_includes_marketplace(client: httpx.AsyncClient) -> None:
    await client.post("/me/bootstrap")
    listing_id = uuid.uuid4()
    r = await client.put(
        f"/marketplace/listings/{listing_id}",
        json={
            "title": "Chaise",
            "category": "home",
            "condition": "good",
            "price": 25000,
            "city": "Thiès",
        },
    )
    assert r.status_code == 200
    market = (await client.get("/me/export")).json()["marketplace"]
    assert [item["title"] for item in market["listings"]] == ["Chaise"]
