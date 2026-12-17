"""Rapports : calcul du bénéfice (critère de validation de la Phase 3)."""

import uuid
from datetime import UTC, date, datetime, timedelta

import httpx
import pytest

from app.services.reports import period_bounds
from tests.helpers import change, onboard, push


def at(day: date, hour: int = 10) -> str:
    return datetime(day.year, day.month, day.day, hour, tzinfo=UTC).isoformat()


TODAY = datetime.now(UTC).date()


@pytest.mark.parametrize(
    ("period", "today", "expected"),
    [
        ("day", date(2026, 11, 28), (date(2026, 11, 28), date(2026, 11, 29))),
        ("week", date(2026, 11, 28), (date(2026, 11, 23), date(2026, 11, 30))),  # samedi → lundi
        ("week", date(2026, 11, 23), (date(2026, 11, 23), date(2026, 11, 30))),  # lundi
        ("month", date(2026, 11, 28), (date(2026, 11, 1), date(2026, 12, 1))),
        ("month", date(2026, 12, 31), (date(2026, 12, 1), date(2027, 1, 1))),
    ],
)
def test_period_bounds(period: str, today: date, expected: tuple[date, date]) -> None:
    assert period_bounds(period, today) == expected  # type: ignore[arg-type]


async def test_profit_of_the_day_matches_the_mockup(client: httpx.AsyncClient) -> None:
    """Maquette 09 : ventes 42 000, dépenses 23 500 → « Ce que j'ai gagné » 18 500 F."""
    shop = await onboard(client)
    await push(
        client,
        shop,
        [
            change("sales", total=25000, payment_method="cash", sold_at=at(TODAY, 8)),
            change("sales", total=17000, payment_method="wave", sold_at=at(TODAY, 9)),
            change(
                "expenses", amount=20000, category="goods", wallet="business", spent_at=at(TODAY, 7)
            ),
            change(
                "expenses",
                amount=3500,
                category="transport",
                wallet="business",
                spent_at=at(TODAY, 8),
            ),
            # Argent de la maison : affiché à part, ne réduit pas le bénéfice.
            change(
                "expenses", amount=5000, category="food", wallet="personal", spent_at=at(TODAY, 12)
            ),
            # Hier : ne compte pas aujourd'hui.
            change(
                "sales", total=99000, payment_method="cash", sold_at=at(TODAY - timedelta(days=1))
            ),
        ],
    )
    body = (await client.get("/reports/summary", params={"shop_id": str(shop)})).json()
    assert body["sales_total"] == 42000
    assert body["expenses_business"] == 23500
    assert body["expenses_personal"] == 5000
    assert body["profit"] == 18500
    assert body["sales_count"] == 2
    assert body["sales_by_method"] == {"cash": 25000, "wave": 17000}


async def test_sale_with_several_methods_is_split_by_method(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    customer, mixed, cancelled = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    await push(
        client,
        shop,
        [
            change("customers", customer, name="Fatou Diop"),
            change("sales", total=10000, payment_method="cash", sold_at=at(TODAY, 8)),
            change(
                "sales",
                mixed,
                customer_id=str(customer),
                total=100000,
                payment_method="mixed",
                sold_at=at(TODAY, 9),
            ),
            change("sale_payments", sale_id=str(mixed), method="cash", amount=50000),
            change("sale_payments", sale_id=str(mixed), method="wave", amount=30000),
            change("debts", customer_id=str(customer), sale_id=str(mixed), amount_initial=20000),
            # Vente en plusieurs moyens annulée : ne compte pas.
            change("sales", cancelled, total=7000, payment_method="mixed", sold_at=at(TODAY, 10)),
            change("sale_payments", sale_id=str(cancelled), method="wave", amount=7000),
            change(
                "sales",
                total=7000,
                payment_method="mixed",
                sold_at=at(TODAY, 11),
                reverses_id=str(cancelled),
            ),
        ],
    )
    body = (await client.get("/reports/summary", params={"shop_id": str(shop)})).json()
    assert body["sales_total"] == 110000
    assert body["sales_by_method"] == {"cash": 60000, "wave": 30000, "credit": 20000}


async def test_cancelled_sale_does_not_count(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    sale = uuid.uuid4()
    await push(
        client,
        shop,
        [
            change("sales", sale, total=5000, payment_method="cash", sold_at=at(TODAY)),
            change(
                "sales", total=5000, payment_method="cash", sold_at=at(TODAY), reverses_id=str(sale)
            ),
            change("sales", total=1500, payment_method="cash", sold_at=at(TODAY)),
        ],
    )
    body = (await client.get("/reports/summary", params={"shop_id": str(shop)})).json()
    assert (body["sales_total"], body["sales_count"], body["profit"]) == (1500, 1, 1500)


async def test_negative_profit_is_reported(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    await push(
        client,
        shop,
        [
            change("sales", total=2000, payment_method="cash", sold_at=at(TODAY)),
            change(
                "expenses", amount=10000, category="rent", wallet="business", spent_at=at(TODAY)
            ),
        ],
    )
    body = (await client.get("/reports/summary", params={"shop_id": str(shop)})).json()
    assert body["profit"] == -8000


async def test_week_month_series_and_best_sellers(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    rice, oil = uuid.uuid4(), uuid.uuid4()
    changes = [
        change("products", rice, name="Riz parfumé", sell_price=2500, stock_qty=50),
        change("products", oil, name="Huile 2 L", sell_price=3500, stock_qty=50),
    ]
    for days_ago, qty_rice in [(0, 3), (1, 5), (6, 4)]:
        sale = uuid.uuid4()
        day = TODAY - timedelta(days=days_ago)
        changes += [
            change(
                "sales", sale, total=qty_rice * 2500 + 3500, payment_method="cash", sold_at=at(day)
            ),
            change(
                "sale_items",
                sale_id=str(sale),
                product_id=str(rice),
                label="Riz parfumé",
                qty=qty_rice,
                unit_price=2500,
            ),
            change(
                "sale_items",
                sale_id=str(sale),
                product_id=str(oil),
                label="Huile 2 L",
                qty=1,
                unit_price=3500,
            ),
        ]
    changes.append(
        change(
            "expenses",
            amount=4000,
            category="transport",
            wallet="business",
            spent_at=at(TODAY - timedelta(days=1)),
        )
    )
    await push(client, shop, changes)

    month = (
        await client.get("/reports/summary", params={"shop_id": str(shop), "period": "month"})
    ).json()
    in_month = [d for d in (0, 1, 6) if (TODAY - timedelta(days=d)).month == TODAY.month]
    assert month["sales_count"] == len(in_month)

    day = (await client.get("/reports/summary", params={"shop_id": str(shop)})).json()
    assert day["top_products"] == [
        {"label": "Riz parfumé", "qty": 3, "revenue": 7500},
        {"label": "Huile 2 L", "qty": 1, "revenue": 3500},
    ]
    daily = day["daily"]
    assert [d["date"] for d in daily] == [str(TODAY - timedelta(days=6 - i)) for i in range(7)]
    assert daily[6]["sales"] == 3 * 2500 + 3500
    assert daily[5] == {
        "date": str(TODAY - timedelta(days=1)),
        "sales": 5 * 2500 + 3500,
        "expenses": 4000,
    }
    assert daily[0]["sales"] == 4 * 2500 + 3500
    assert daily[3]["sales"] == 0


async def test_report_includes_debts_to_collect(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    customer = uuid.uuid4()
    await push(
        client,
        shop,
        [
            change("customers", customer, name="Awa Ndiaye"),
            change("debts", customer_id=str(customer), amount_initial=15000, due_date="2026-01-10"),
            change("debts", customer_id=str(customer), amount_initial=5000, due_date="2099-01-10"),
        ],
    )
    body = (await client.get("/reports/summary", params={"shop_id": str(shop)})).json()
    assert (body["debts_outstanding"], body["debts_late"]) == (20000, 1)


async def test_report_of_another_shop_is_not_found(client: httpx.AsyncClient) -> None:
    await onboard(client)
    r = await client.get("/reports/summary", params={"shop_id": str(uuid.uuid4())})
    assert r.status_code == 404
