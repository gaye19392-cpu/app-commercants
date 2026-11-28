"""Score de confiance : algorithme expliqué, calcul sur les données, consentement révocable."""

import uuid
from datetime import UTC, datetime, timedelta

import httpx
import pytest

from app.services.trust import Metrics, compute_score
from tests.helpers import change, onboard, push

TODAY = datetime.now(UTC).date()


def at(days_ago: int, hour: int = 10) -> str:
    d = TODAY - timedelta(days=days_ago)
    return datetime(d.year, d.month, d.day, hour, tzinfo=UTC).isoformat()


EMPTY = Metrics(0, 60, 0, 0, 0, 0, 0)
GOOD = Metrics(
    active_days_60=54,
    window_days=60,
    days_since_first_sale=200,
    avg_monthly_sales=600_000,
    debts_due=10,
    debts_paid_on_time=9,
    expense_weeks_12=11,
)


def test_empty_shop_scores_only_the_neutral_repayment_points() -> None:
    score, level, factors = compute_score(EMPTY)
    assert score == 10 and level == "à construire"
    assert [f.points for f in factors] == [0, 0, 0, 10, 0]
    assert sum(f.max_points for f in factors) == 100


def test_regular_shop_scores_high_and_every_factor_is_explained() -> None:
    score, level, factors = compute_score(GOOD)
    assert {f.key: f.points for f in factors} == {
        "regularity": 27,
        "seniority": 15,
        "volume": 20,
        "repayments": 18,
        "expenses": 14,
    }
    assert score == 94 and level == "très bon"
    assert all(f.detail and f.tip for f in factors)


@pytest.mark.parametrize(
    ("change_field", "value", "expected_delta"),
    [("active_days_60", 27, -13), ("debts_paid_on_time", 4, -10), ("expense_weeks_12", 3, -10)],
)
def test_each_factor_moves_the_score(change_field: str, value: int, expected_delta: int) -> None:
    base, _, _ = compute_score(GOOD)
    other, _, _ = compute_score(Metrics(**{**GOOD.__dict__, change_field: value}))
    assert other - base == expected_delta


def test_levels() -> None:
    mid = Metrics(30, 60, 90, 50_000, 0, 0, 6)
    score, level, _ = compute_score(mid)
    assert 40 <= score < 70 and level == "bon"


async def test_score_from_real_data_and_revocable_sharing(
    client: httpx.AsyncClient, anon_client: httpx.AsyncClient
) -> None:
    shop = await onboard(client)
    customer, late_debt, paid_debt = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    changes = [
        change("sales", total=20000, payment_method="cash", sold_at=at(d)) for d in range(0, 30, 2)
    ]
    changes += [
        change("expenses", amount=3000, category="goods", wallet="business", spent_at=at(d))
        for d in (1, 8, 15)
    ]
    changes += [
        change("customers", customer, name="Awa"),
        change(
            "debts",
            paid_debt,
            customer_id=str(customer),
            amount_initial=5000,
            due_date=str(TODAY - timedelta(days=5)),
        ),
        change("payments", debt_id=str(paid_debt), amount=5000, method="cash", paid_at=at(8)),
        change(
            "debts",
            late_debt,
            customer_id=str(customer),
            amount_initial=8000,
            due_date=str(TODAY - timedelta(days=3)),
        ),
    ]
    await push(client, shop, changes)

    r = await client.post("/reports/trust-score", params={"shop_id": str(shop)})
    assert r.status_code == 200, r.text
    body = r.json()
    factors = {f["key"]: f for f in body["factors"]}
    assert factors["regularity"]["detail"].startswith("15 jours avec des ventes notées sur 29")
    assert factors["repayments"]["points"] == 10  # 1 dette à temps sur 2 échues
    assert factors["expenses"]["detail"].startswith("Dépenses notées pendant 3 semaines")
    assert 0 < body["score"] < 100
    assert body["verify_url"] is None and body["shared_with_consent"] is False
    assert "pas une décision de crédit" in body["disclaimer"]

    # Rien n'est visible sans accord…
    page = await anon_client.get(f"/v/{body['id']}")
    assert page.status_code == 404
    # … visible après accord explicite …
    shared = (
        await client.put(
            f"/reports/trust-score/{body['id']}/consent",
            params={"shop_id": str(shop)},
            json={"shared": True},
        )
    ).json()
    assert shared["verify_url"].endswith(f"/v/{body['id']}")
    page = await anon_client.get(f"/v/{body['id']}")
    assert (
        page.status_code == 200
        and f"{body['score']}/100" in page.text
        and "pas une décision de crédit" in page.text
    )
    # … et de nouveau invisible dès que l'accord est retiré.
    await client.put(
        f"/reports/trust-score/{body['id']}/consent",
        params={"shop_id": str(shop)},
        json={"shared": False},
    )
    assert (await anon_client.get(f"/v/{body['id']}")).status_code == 404


async def test_cannot_share_another_shop_report(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    r = await client.put(
        f"/reports/trust-score/{uuid.uuid4()}/consent",
        params={"shop_id": str(shop)},
        json={"shared": True},
    )
    assert r.status_code == 404
