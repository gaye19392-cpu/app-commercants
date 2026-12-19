"""Synchronisation hors ligne : idempotence, immuabilité, conflits, stock, dettes, isolation."""

import uuid
from typing import Any

import httpx

from tests.conftest import make_token
from tests.helpers import change, onboard, pull_all, push, row

NOW = "2026-11-28T08:00:00Z"


async def test_offline_day_is_synced_then_pulled_back(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    rice, sale = uuid.uuid4(), uuid.uuid4()
    result = await push(
        client,
        shop,
        [
            change(
                "products",
                rice,
                name="Riz parfumé 5 kg",
                buy_price=2000,
                sell_price=2500,
                stock_qty=12,
                low_stock_threshold=3,
            ),
            change("sales", sale, total=5000, payment_method="cash", sold_at=NOW),
            change(
                "sale_items",
                sale_id=str(sale),
                product_id=str(rice),
                label="Riz parfumé 5 kg",
                qty=2,
                unit_price=2500,
                unit_cost=2000,
            ),
            change("expenses", amount=5000, category="transport", wallet="business", spent_at=NOW),
        ],
    )
    assert len(result["accepted"]) == 4 and result["rejected"] == []

    rows = await pull_all(client, shop)
    assert {r["table"] for r in rows} == {"products", "sales", "sale_items", "expenses"}
    assert [r["server_seq"] for r in rows] == sorted(r["server_seq"] for r in rows)
    # Le stock a été baissé par le serveur à partir de la vente : 12 - 2.
    assert (await row(client, shop, "products", rice))["stock_qty"] == 10


async def test_same_batch_sent_twice_is_applied_once(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    rice, sale = uuid.uuid4(), uuid.uuid4()
    await push(client, shop, [change("products", rice, name="Riz", sell_price=2500, stock_qty=10)])
    batch = uuid.uuid4()
    changes = [
        change("sales", sale, total=2500, payment_method="cash", sold_at=NOW),
        change(
            "sale_items",
            sale_id=str(sale),
            product_id=str(rice),
            label="Riz",
            qty=1,
            unit_price=2500,
        ),
    ]
    first = await push(client, shop, changes, batch_id=batch)
    again = await push(client, shop, changes, batch_id=batch)  # coupure réseau → renvoi
    assert first["replayed"] is False and again["replayed"] is True
    assert again["accepted"] == first["accepted"]
    assert (await row(client, shop, "products", rice))["stock_qty"] == 9


async def test_same_sale_in_two_batches_is_not_duplicated(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    sale = change("sales", total=1000, payment_method="cash", sold_at=NOW)
    await push(client, shop, [sale])
    result = await push(client, shop, [sale])
    assert result["rejected"] == []
    assert len([r for r in await pull_all(client, shop) if r["table"] == "sales"]) == 1


async def test_financial_entries_cannot_be_modified_or_deleted(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    sale = uuid.uuid4()
    await push(
        client, shop, [change("sales", sale, total=1000, payment_method="cash", sold_at=NOW)]
    )
    await push(client, shop, [change("sales", sale, total=1, payment_method="cash", sold_at=NOW)])
    assert (await row(client, shop, "sales", sale))["total"] == 1000

    result = await push(client, shop, [change("sales", sale, op="delete")])
    assert result["rejected"][0]["code"] == "immutable"


async def test_cancel_sale_restores_stock(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    oil, sale = uuid.uuid4(), uuid.uuid4()
    await push(
        client,
        shop,
        [
            change("products", oil, name="Huile 2 L", sell_price=3500, stock_qty=8),
            change("sales", sale, total=7000, payment_method="cash", sold_at=NOW),
            change(
                "sale_items",
                sale_id=str(sale),
                product_id=str(oil),
                label="Huile 2 L",
                qty=2,
                unit_price=3500,
            ),
        ],
    )
    assert (await row(client, shop, "products", oil))["stock_qty"] == 6
    # « Annuler » juste après la vente : écriture d'annulation.
    await push(
        client,
        shop,
        [change("sales", total=7000, payment_method="cash", sold_at=NOW, reverses_id=str(sale))],
    )
    assert (await row(client, shop, "products", oil))["stock_qty"] == 8


async def test_two_phones_selling_offline_both_count(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    sugar = uuid.uuid4()
    await push(
        client, shop, [change("products", sugar, name="Sucre 1 kg", sell_price=1500, stock_qty=10)]
    )
    for device in ("phone-boutique-a", "phone-boutique-b"):
        sale = uuid.uuid4()
        await push(
            client,
            shop,
            [
                change("sales", sale, total=1500, payment_method="cash", sold_at=NOW),
                change(
                    "sale_items",
                    sale_id=str(sale),
                    product_id=str(sugar),
                    label="Sucre",
                    qty=1,
                    unit_price=1500,
                ),
                # Le téléphone envoie aussi sa propre valeur de stock (9) : elle est ignorée.
                change("products", sugar, stock_qty=9, base_version=1),
            ],
            device_id=device,
        )
    assert (await row(client, shop, "products", sugar))["stock_qty"] == 8


async def test_restock_is_added_not_overwritten(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    tea = uuid.uuid4()
    await push(
        client, shop, [change("products", tea, name="Thé vert", sell_price=1500, stock_qty=2)]
    )
    await push(client, shop, [change("products", tea, stock_delta=24, fields=["stock_delta"])])
    assert (await row(client, shop, "products", tea))["stock_qty"] == 26


async def test_concurrent_edits_merge_field_by_field(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    product = uuid.uuid4()
    await push(client, shop, [change("products", product, name="Riz", sell_price=2500)])
    # Téléphone A change le prix, téléphone B (hors ligne, version 1 aussi) change le nom.
    await push(
        client,
        shop,
        [change("products", product, sell_price=2700, base_version=1, fields=["sell_price"])],
    )
    result = await push(
        client,
        shop,
        [
            change(
                "products",
                product,
                name="Riz parfumé",
                sell_price=2500,
                base_version=1,
                fields=["name"],
            )
        ],
    )
    assert result["conflicts"] == [
        {"table": "products", "id": str(product), "fields": ["name"], "server_version": 2}
    ]
    data = await row(client, shop, "products", product)
    assert (data["name"], data["sell_price"], data["version"]) == ("Riz parfumé", 2700, 3)


async def test_soft_delete_propagates_and_blocks_later_edits(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    customer = uuid.uuid4()
    await push(client, shop, [change("customers", customer, name="Omar Sow")])
    await push(client, shop, [change("customers", customer, op="delete")])
    pulled = [r for r in await pull_all(client, shop) if r["id"] == str(customer)]
    assert pulled[-1]["deleted"] is True
    result = await push(client, shop, [change("customers", customer, name="Omar")])
    assert result["rejected"][0]["code"] == "deleted"


async def test_debt_lifecycle_partial_then_paid(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    awa, sale, debt = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    await push(
        client,
        shop,
        [
            change("customers", awa, name="Awa Ndiaye", phone="+221771234567", sms_consent=True),
            change(
                "sales",
                sale,
                customer_id=str(awa),
                total=25000,
                payment_method="credit",
                sold_at=NOW,
            ),
            # Le téléphone envoie un reste à payer faux : le serveur le recalcule.
            change(
                "debts",
                debt,
                customer_id=str(awa),
                sale_id=str(sale),
                amount_initial=25000,
                amount_remaining=1,
                status="paid",
                due_date="2099-06-10",
            ),
        ],
    )
    data = await row(client, shop, "debts", debt)
    assert (data["amount_remaining"], data["status"]) == (25000, "open")

    await push(
        client,
        shop,
        [change("payments", debt_id=str(debt), amount=10000, method="wave", paid_at=NOW)],
    )
    data = await row(client, shop, "debts", debt)
    assert (data["amount_remaining"], data["status"]) == (15000, "partial")

    await push(
        client,
        shop,
        [change("payments", debt_id=str(debt), amount=15000, method="cash", paid_at=NOW)],
    )
    data = await row(client, shop, "debts", debt)
    assert (data["amount_remaining"], data["status"]) == (0, "paid")


async def test_overdue_debt_with_partial_payment_is_late(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    customer, debt = uuid.uuid4(), uuid.uuid4()
    await push(
        client,
        shop,
        [
            change("customers", customer, name="Fatou Diop"),
            change(
                "debts",
                debt,
                customer_id=str(customer),
                amount_initial=12000,
                due_date="2026-06-11",
            ),
            change("payments", debt_id=str(debt), amount=2000, method="cash", paid_at=NOW),
        ],
    )
    data = await row(client, shop, "debts", debt)
    assert (data["amount_remaining"], data["status"]) == (10000, "late")


async def test_cancelled_payment_is_not_counted(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    customer, debt, payment = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    await push(
        client,
        shop,
        [
            change("customers", customer, name="Ibrahima Fall"),
            change(
                "debts", debt, customer_id=str(customer), amount_initial=8000, due_date="2099-01-01"
            ),
            change("payments", payment, debt_id=str(debt), amount=8000, method="cash", paid_at=NOW),
        ],
    )
    assert (await row(client, shop, "debts", debt))["status"] == "paid"
    await push(
        client,
        shop,
        [
            change(
                "payments",
                debt_id=str(debt),
                amount=8000,
                method="cash",
                paid_at=NOW,
                reverses_id=str(payment),
            )
        ],
    )
    data = await row(client, shop, "debts", debt)
    assert (data["amount_remaining"], data["status"]) == (8000, "open")


async def test_cancelled_credit_sale_removes_unpaid_debt(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    customer, sale, debt = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    await push(
        client,
        shop,
        [
            change("customers", customer, name="Moussa Diop"),
            change(
                "sales",
                sale,
                customer_id=str(customer),
                total=20000,
                payment_method="credit",
                sold_at=NOW,
            ),
            change(
                "debts", debt, customer_id=str(customer), sale_id=str(sale), amount_initial=20000
            ),
        ],
    )
    await push(
        client,
        shop,
        [change("sales", total=20000, payment_method="credit", sold_at=NOW, reverses_id=str(sale))],
    )
    pulled = [r for r in await pull_all(client, shop) if r["id"] == str(debt)]
    assert pulled[-1]["deleted"] is True


async def test_one_bad_change_does_not_block_the_batch(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    good = uuid.uuid4()
    result = await push(
        client,
        shop,
        [
            change("sales", payment_method="bitcoin", total=100, sold_at=NOW),
            change("sales", total="beaucoup", payment_method="cash", sold_at=NOW),
            change("sales", total=100, payment_method="cash", sold_at="2026-11-28T08:00:00"),
            change("expenses", amount=500, category="goods"),  # spent_at manquant
            change("sales", good, total=100, payment_method="cash", sold_at=NOW),
        ],
    )
    assert result["accepted"] == [str(good)]
    assert [r["code"] for r in result["rejected"]] == ["invalid_data"] * 4
    assert "total" in result["rejected"][1]["message"]
    assert "fuseau" in result["rejected"][2]["message"]


async def test_full_sqlite_rows_are_accepted(client: httpx.AsyncClient) -> None:
    """Le téléphone envoie la ligne complète de SQLite (id, shop_id, version…) : ces
    colonnes gérées par le serveur sont ignorées, pas refusées."""
    shop = await onboard(client)
    customer = uuid.uuid4()
    result = await push(
        client,
        shop,
        [
            change(
                "customers",
                customer,
                id=str(customer),
                shop_id=str(uuid.uuid4()),
                version=42,
                server_seq=999,
                name="Awa",
                deleted_at=None,
            )
        ],
    )
    assert result["accepted"] == [str(customer)]
    data = await row(client, shop, "customers", customer)
    assert (data["shop_id"], data["version"]) == (str(shop), 1)


async def test_unknown_columns_are_rejected(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    result = await push(client, shop, [change("customers", name="Awa", is_admin=True)])
    assert result["rejected"][0]["code"] == "invalid_data"


async def test_pull_pagination_returns_everything_in_order(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    await push(client, shop, [change("customers", name=f"Client {i}") for i in range(30)])
    seen, cursor, pages = [], 0, 0
    while True:
        body = (
            await client.get(
                "/sync/pull", params={"shop_id": str(shop), "cursor": cursor, "limit": 7}
            )
        ).json()
        seen += body["changes"]
        cursor, pages = body["next_cursor"], pages + 1
        if not body["has_more"]:
            break
    assert len(seen) == 30 and pages == 5
    assert len({r["id"] for r in seen}) == 30
    # Rien de nouveau : la page suivante est vide et le curseur ne bouge pas.
    empty = (await client.get("/sync/pull", params={"shop_id": str(shop), "cursor": cursor})).json()
    assert empty["changes"] == [] and empty["next_cursor"] == cursor


async def test_shops_are_isolated(
    client: httpx.AsyncClient, anon_client: httpx.AsyncClient
) -> None:
    shop = await onboard(client)
    customer = uuid.uuid4()
    await push(client, shop, [change("customers", customer, name="Awa")])

    other = {"Authorization": f"Bearer {make_token()}"}
    await anon_client.post("/api/v1/me/bootstrap", headers=other)
    other_shop = uuid.uuid4()
    await anon_client.post(
        "/api/v1/shops",
        headers=other,
        json={"id": str(other_shop), "name": "Autre", "activity_type": "food"},
    )

    # Ni lecture ni écriture sur la boutique d'un autre.
    r = await anon_client.get("/api/v1/sync/pull", headers=other, params={"shop_id": str(shop)})
    assert r.status_code == 404
    r = await anon_client.post(
        "/api/v1/sync/push",
        headers=other,
        json={
            "batch_id": str(uuid.uuid4()),
            "shop_id": str(shop),
            "device_id": "pirate-phone",
            "changes": [change("customers", name="Pirate")],
        },
    )
    assert r.status_code == 404

    # Ni réutilisation d'un identifiant, ni référence vers le client d'une autre boutique.
    r = await anon_client.post(
        "/api/v1/sync/push",
        headers=other,
        json={
            "batch_id": str(uuid.uuid4()),
            "shop_id": str(other_shop),
            "device_id": "pirate-phone",
            "changes": [
                change("customers", customer, name="Volé"),
                change("debts", customer_id=str(customer), amount_initial=1000),
            ],
        },
    )
    codes = [x["code"] for x in r.json()["rejected"]]
    assert codes == ["id_conflict", "unknown_reference"]
    assert (await row(client, shop, "customers", customer))["name"] == "Awa"


async def test_batch_too_large_is_refused(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    r = await client.post(
        "/sync/push",
        json={
            "batch_id": str(uuid.uuid4()),
            "shop_id": str(shop),
            "device_id": "device-test-0001",
            "changes": [change("customers", name="x") for _ in range(201)],
        },
    )
    assert r.status_code == 413
    assert r.json()["error"]["code"] == "batch_too_large"


async def test_expense_cash_method_is_kept_and_checked(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    wave, legacy, bad = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    result = await push(
        client,
        shop,
        [
            change(
                "expenses",
                wave,
                amount=1500,
                category="transport",
                wallet="business",
                method="wave",
                spent_at=NOW,
            ),
            # Ancienne version de l'application : pas de moyen de paiement.
            change(
                "expenses", legacy, amount=800, category="food", wallet="personal", spent_at=NOW
            ),
            change(
                "expenses",
                bad,
                amount=800,
                category="food",
                wallet="business",
                method="credit",
                spent_at=NOW,
            ),
        ],
    )
    assert len(result["accepted"]) == 2
    assert [r["id"] for r in result["rejected"]] == [str(bad)]
    assert (await row(client, shop, "expenses", wave))["method"] == "wave"
    assert (await row(client, shop, "expenses", legacy))["method"] is None


async def test_sale_paid_with_several_methods(client: httpx.AsyncClient) -> None:
    """100 000 F : 50 000 en espèces, 30 000 par Wave, 20 000 à crédit (dette du client)."""
    shop = await onboard(client)
    customer, sale, debt = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    result = await push(
        client,
        shop,
        [
            change("customers", customer, name="Fatou Diop"),
            change(
                "sales",
                sale,
                customer_id=str(customer),
                total=100000,
                payment_method="mixed",
                sold_at=NOW,
            ),
            change("sale_payments", sale_id=str(sale), method="cash", amount=50000),
            change("sale_payments", sale_id=str(sale), method="wave", amount=30000),
            change(
                "debts", debt, customer_id=str(customer), sale_id=str(sale), amount_initial=20000
            ),
        ],
    )
    assert len(result["accepted"]) == 5 and result["rejected"] == []
    rows = await pull_all(client, shop)
    parts = sorted(r["data"]["amount"] for r in rows if r["table"] == "sale_payments")
    assert parts == [30000, 50000]
    assert (await row(client, shop, "debts", debt))["amount_remaining"] == 20000


async def test_sale_payment_parts_are_checked(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    sale = uuid.uuid4()
    await push(
        client, shop, [change("sales", sale, total=5000, payment_method="mixed", sold_at=NOW)]
    )
    result = await push(
        client,
        shop,
        [
            # « Crédit » n'est pas une part payée : c'est une dette.
            change("sale_payments", sale_id=str(sale), method="credit", amount=1000),
            change("sale_payments", sale_id=str(sale), method="cash", amount=0),
        ],
    )
    assert {r["code"] for r in result["rejected"]} == {"invalid_data"}
    assert len(result["rejected"]) == 2


def _closing(**values: object) -> dict[str, object]:
    base: dict[str, object] = {
        "period_start": "2026-11-28T00:00:00Z",
        "closed_at": "2026-11-28T20:00:00Z",
        "opening_cash": 10000,
        "cash_in": 45000,
        "cash_out": 5000,
        "expected_cash": 50000,
        "counted_cash": 48000,
        "withdrawn": 30000,
    }
    return base | values


async def test_cash_closing_is_synced_and_can_be_recounted(client: httpx.AsyncClient) -> None:
    """Le soir : 50 000 F attendus, 48 000 comptés ; puis recompté à 50 000 (remplace)."""
    shop = await onboard(client)
    first, second = uuid.uuid4(), uuid.uuid4()
    result = await push(
        client,
        shop,
        [
            change("cash_closings", first, **_closing(note="Billet de 2 000 introuvable")),
            change(
                "cash_closings",
                second,
                **_closing(counted_cash=50000, closed_at="2026-11-28T20:10:00Z"),
                replaces_id=str(first),
            ),
        ],
    )
    assert result["rejected"] == [] and len(result["accepted"]) == 2
    rows = [r for r in await pull_all(client, shop) if r["table"] == "cash_closings"]
    assert sorted(r["data"]["counted_cash"] for r in rows) == [48000, 50000]

    # Écriture financière : ni modification ni suppression.
    again = await push(
        client,
        shop,
        [
            change("cash_closings", first, **_closing(counted_cash=40000)),
            {"table": "cash_closings", "op": "delete", "id": str(first), "data": {}},
        ],
    )
    assert (await row(client, shop, "cash_closings", first))["counted_cash"] == 48000
    assert [r["code"] for r in again["rejected"]] == ["immutable"]


async def test_cash_closing_amounts_are_checked(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    result = await push(
        client,
        shop,
        [
            # Attendu ≠ fond + entrées − sorties.
            change("cash_closings", **_closing(expected_cash=99999)),
            # On ne retire pas plus que ce qu'on a compté.
            change("cash_closings", **_closing(withdrawn=60000)),
            change("cash_closings", **_closing(counted_cash=-1)),
        ],
    )
    assert len(result["rejected"]) == 3
    assert result["accepted"] == []


def _movement(product: uuid.UUID, **values: object) -> dict[str, object]:
    base: dict[str, object] = {
        "product_id": str(product),
        "kind": "loss",
        "reason": "broken",
        "qty_delta": -2,
        "qty_before": 20,
        "unit_cost": 750,
        "moved_at": "2026-12-18T09:00:00Z",
    }
    return base | values


async def test_stock_movements_change_server_stock_once(client: httpx.AsyncClient) -> None:
    """Perte de 2, inventaire (−3), réassort de 10 : ajoutés au stock, une seule fois."""
    shop = await onboard(client)
    rice, loss, count, restock = uuid.uuid4(), uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    await push(client, shop, [change("products", rice, name="Riz", sell_price=900, stock_qty=20)])
    movements = [
        change("stock_movements", loss, **_movement(rice, note="Sac déchiré")),
        change(
            "stock_movements", count, **_movement(rice, kind="count", reason=None, qty_delta=-3)
        ),
        change(
            "stock_movements",
            restock,
            **_movement(rice, kind="restock", reason=None, qty_delta=10, qty_before=None),
        ),
    ]
    result = await push(client, shop, movements)
    assert result["rejected"] == [] and len(result["accepted"]) == 3
    assert (await row(client, shop, "products", rice))["stock_qty"] == 25

    # Renvoi après coupure : rien n'est compté deux fois ; ni modification ni suppression.
    again = await push(
        client,
        shop,
        [
            *movements,
            {"table": "stock_movements", "op": "delete", "id": str(loss), "data": {}},
        ],
    )
    assert [r["code"] for r in again["rejected"]] == ["immutable"]
    assert (await row(client, shop, "products", rice))["stock_qty"] == 25
    pulled = [r for r in await pull_all(client, shop) if r["table"] == "stock_movements"]
    assert sorted(r["data"]["qty_delta"] for r in pulled) == [-3, -2, 10]


async def test_stock_movements_are_checked(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    rice = uuid.uuid4()
    await push(client, shop, [change("products", rice, name="Riz", sell_price=900, stock_qty=5)])
    bad = [
        _movement(rice, reason=None),  # perte sans motif
        _movement(rice, kind="count", reason="broken"),  # motif hors perte
        _movement(rice, qty_delta=3),  # perte positive
        _movement(rice, kind="restock", reason=None, qty_delta=-1),  # réassort négatif
        _movement(rice, kind="adjust", reason=None, qty_delta=0),  # correction nulle
        _movement(rice, reason="lost_in_space"),  # motif inconnu
    ]
    result = await push(client, shop, [change("stock_movements", uuid.uuid4(), **m) for m in bad])
    assert [r["code"] for r in result["rejected"]] == ["invalid_data"] * len(bad)
    # Produit inconnu de cette boutique (le contrôle entre boutiques est testé plus haut).
    foreign = await push(
        client, shop, [change("stock_movements", uuid.uuid4(), **_movement(uuid.uuid4()))]
    )
    assert [r["code"] for r in foreign["rejected"]] == ["unknown_reference"]
    assert (await row(client, shop, "products", rice))["stock_qty"] == 5


async def test_wholesale_price_is_synced_and_checked(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    rice = uuid.uuid4()
    await push(
        client,
        shop,
        [
            change(
                "products",
                rice,
                name="Riz",
                sell_price=900,
                wholesale_price=850,
                wholesale_min_qty=10,
            )
        ],
    )
    data = await row(client, shop, "products", rice)
    assert (data["wholesale_price"], data["wholesale_min_qty"]) == (850, 10)
    # Supprimer le prix de gros : les deux colonnes ensemble.
    await push(
        client,
        shop,
        [
            change(
                "products",
                rice,
                wholesale_price=None,
                wholesale_min_qty=None,
                base_version=1,
                fields=["wholesale_price", "wholesale_min_qty"],
            )
        ],
    )
    data = await row(client, shop, "products", rice)
    assert (data["wholesale_price"], data["wholesale_min_qty"]) == (None, None)
    bad = [
        {"wholesale_price": 800},  # prix sans quantité
        {"wholesale_min_qty": 5},  # quantité sans prix
        {"wholesale_price": 800, "wholesale_min_qty": 1},  # « gros » dès 1 unité
        {"wholesale_price": -1, "wholesale_min_qty": 5},
    ]
    result = await push(
        client,
        shop,
        [change("products", uuid.uuid4(), name="Sucre", sell_price=700, **b) for b in bad],
    )
    assert [r["code"] for r in result["rejected"]] == ["invalid_data"] * len(bad)


async def test_promotion_and_discount_are_synced_and_checked(
    client: httpx.AsyncClient,
) -> None:
    shop = await onboard(client)
    rice = uuid.uuid4()
    await push(
        client,
        shop,
        [
            change(
                "products",
                rice,
                name="Riz",
                sell_price=1000,
                promo_price=900,
                promo_until="2026-12-31",
            )
        ],
    )
    data = await row(client, shop, "products", rice)
    assert (data["promo_price"], data["promo_until"]) == (900, "2026-12-31")
    # Promotion sans fin, puis retirée.
    await push(
        client,
        shop,
        [change("products", rice, promo_until=None, base_version=1, fields=["promo_until"])],
    )
    assert (await row(client, shop, "products", rice))["promo_until"] is None
    await push(
        client,
        shop,
        [change("products", rice, promo_price=None, base_version=2, fields=["promo_price"])],
    )
    assert (await row(client, shop, "products", rice))["promo_price"] is None

    # Vente : 2 riz en promo (prix normal 1000) puis 100 F de remise sur le total.
    sale, item = uuid.uuid4(), uuid.uuid4()
    await push(
        client,
        shop,
        [
            change("sales", sale, total=1700, discount=100, payment_method="cash", sold_at=NOW),
            change(
                "sale_items",
                item,
                sale_id=str(sale),
                product_id=str(rice),
                label="Riz",
                qty=2,
                unit_price=900,
                original_price=1000,
            ),
        ],
    )
    assert (await row(client, shop, "sales", sale))["discount"] == 100
    assert (await row(client, shop, "sale_items", item))["original_price"] == 1000
    # Une vente envoyée par une ancienne version de l'application : remise 0.
    old = uuid.uuid4()
    await push(client, shop, [change("sales", old, total=500, payment_method="cash", sold_at=NOW)])
    assert (await row(client, shop, "sales", old))["discount"] == 0

    bad: list[tuple[str, dict[str, Any]]] = [
        ("products", {"name": "Sucre", "sell_price": 700, "promo_price": -1}),
        ("products", {"name": "Sucre", "sell_price": 700, "promo_until": "2026-12-31"}),
        (
            "sales",
            {"total": 500, "discount": -5, "payment_method": "cash", "sold_at": NOW},
        ),
    ]
    result = await push(client, shop, [change(t, uuid.uuid4(), **b) for t, b in bad])
    assert [r["code"] for r in result["rejected"]] == ["invalid_data"] * len(bad)


async def test_barcode_is_synced_and_checked(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    rice = uuid.uuid4()
    await push(
        client,
        shop,
        [change("products", rice, name="Riz", sell_price=900, barcode="6111245591234")],
    )
    assert (await row(client, shop, "products", rice))["barcode"] == "6111245591234"
    # Le même code sur un second produit n'est pas refusé (téléphones hors ligne).
    oil = uuid.uuid4()
    same = await push(
        client,
        shop,
        [change("products", oil, name="Huile", sell_price=1500, barcode="6111245591234")],
    )
    assert same["rejected"] == []
    bad = await push(
        client,
        shop,
        [
            change("products", uuid.uuid4(), name="Vide", sell_price=500, barcode=""),
            change("products", uuid.uuid4(), name="Long", sell_price=500, barcode="1" * 33),
        ],
    )
    assert [r["code"] for r in bad["rejected"]] == ["invalid_data", "invalid_data"]


async def test_supplier_purchases_and_payments_are_synced(client: httpx.AsyncClient) -> None:
    """Achat à crédit chez un grossiste, paiement en partie, annulation d'un achat."""
    shop = await onboard(client)
    supplier, purchase, wrong, undo, paid = (uuid.uuid4() for _ in range(5))
    result = await push(
        client,
        shop,
        [
            change("suppliers", supplier, name="Grossiste Sandaga", phone="+221770000000"),
            change(
                "supplier_purchases",
                purchase,
                supplier_id=str(supplier),
                amount=150000,
                purchased_at=NOW,
                note="10 sacs de riz",
            ),
            change(
                "supplier_purchases",
                wrong,
                supplier_id=str(supplier),
                amount=9000,
                purchased_at=NOW,
            ),
            change(
                "supplier_purchases",
                undo,
                supplier_id=str(supplier),
                amount=9000,
                purchased_at=NOW,
                reverses_id=str(wrong),
            ),
            change(
                "expenses",
                paid,
                amount=50000,
                category="goods",
                wallet="business",
                method="wave",
                spent_at=NOW,
                supplier_id=str(supplier),
            ),
        ],
    )
    assert len(result["accepted"]) == 5 and result["rejected"] == []
    pulled = {r["table"] for r in await pull_all(client, shop)}
    assert {"suppliers", "supplier_purchases", "expenses"} <= pulled
    assert (await row(client, shop, "expenses", paid))["supplier_id"] == str(supplier)

    # Un achat ne se modifie pas et ne se supprime pas : on l'annule.
    edit = await push(
        client,
        shop,
        [
            change(
                "supplier_purchases",
                purchase,
                supplier_id=str(supplier),
                amount=1,
                purchased_at=NOW,
            ),
            {"table": "supplier_purchases", "op": "delete", "id": str(purchase), "data": {}},
        ],
    )
    assert (await row(client, shop, "supplier_purchases", purchase))["amount"] == 150000
    assert [r["code"] for r in edit["rejected"]] == ["immutable"]

    # Le fournisseur se modifie comme un client.
    renamed = await push(
        client, shop, [change("suppliers", supplier, name="Grossiste Sandaga (Modou)")]
    )
    assert renamed["rejected"] == []
    assert (await row(client, shop, "suppliers", supplier))["name"] == "Grossiste Sandaga (Modou)"


async def test_supplier_entries_are_checked(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    supplier = uuid.uuid4()
    await push(client, shop, [change("suppliers", supplier, name="Boulangerie")])
    bad = [
        change("supplier_purchases", supplier_id=str(supplier), amount=0, purchased_at=NOW),
        # Payer un fournisseur avec l'argent de la maison ou pour autre chose : refusé.
        change(
            "expenses",
            amount=500,
            category="goods",
            wallet="personal",
            spent_at=NOW,
            supplier_id=str(supplier),
        ),
        change(
            "expenses",
            amount=500,
            category="rent",
            wallet="business",
            spent_at=NOW,
            supplier_id=str(supplier),
        ),
    ]
    result = await push(client, shop, bad)
    assert len(result["rejected"]) == 3 and result["accepted"] == []

    # Fournisseur d'une autre boutique (ou inconnu) : refusé.
    foreign = await push(
        client,
        shop,
        [
            change(
                "supplier_purchases", supplier_id=str(uuid.uuid4()), amount=100, purchased_at=NOW
            ),
            change(
                "expenses",
                amount=100,
                category="goods",
                wallet="business",
                spent_at=NOW,
                supplier_id=str(uuid.uuid4()),
            ),
            change("products", name="Riz", sell_price=500, supplier_id=str(uuid.uuid4())),
        ],
    )
    assert [r["code"] for r in foreign["rejected"]] == ["unknown_reference"] * 3
