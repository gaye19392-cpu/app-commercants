"""Abonnement : gratuit par défaut, essai unique, premium requis pour SMS et 2e boutique."""

import uuid
from typing import Any

import httpx

from app.db.session import get_sessionmaker
from app.models import User
from app.services import subscriptions
from tests.helpers import change, onboard, push


async def test_free_by_default_then_single_trial(client: httpx.AsyncClient) -> None:
    await onboard(client)
    r = await client.get("/me/subscription")
    assert r.status_code == 200
    body = r.json()
    assert (body["plan"], body["status"], body["trial_available"]) == ("free", "none", True)
    assert body["prices"] == {"month": 2000, "year": 20000}
    assert body["premium_features"] == ["sms_reminders", "multi_shop", "staff"]

    r = await client.post("/me/subscription/trial")
    assert (r.json()["plan"], r.json()["status"], r.json()["trial_available"]) == (
        "premium",
        "trialing",
        False,
    )
    r = await client.post("/me/subscription/trial")
    assert r.status_code == 409 and r.json()["error"]["code"] == "trial_used"


async def test_second_shop_and_sms_need_premium(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    r = await client.post(
        "/shops", json={"id": str(uuid.uuid4()), "name": "Boutique 2", "activity_type": "food"}
    )
    assert r.status_code == 403
    assert r.json()["error"] == {
        "code": "premium_required",
        "message": "Cette fonction fait partie de la formule premium.",
        "details": {"feature": "multi_shop"},
    }

    customer, debt = uuid.uuid4(), uuid.uuid4()
    sms = change("reminders", debt_id=str(debt), channel="sms")
    result = await push(
        client,
        shop,
        [
            change("customers", customer, name="Awa", phone="+221771234567", sms_consent=True),
            change(
                "debts", debt, customer_id=str(customer), amount_initial=5000, due_date="2026-12-01"
            ),
            sms,
        ],
    )
    assert [r["code"] for r in result["rejected"]] == ["premium_required"]

    await client.post("/me/subscription/trial")
    result = await push(client, shop, [change("reminders", debt_id=str(debt), channel="sms")])
    assert result["rejected"] == []
    r = await client.post(
        "/shops", json={"id": str(uuid.uuid4()), "name": "Boutique 2", "activity_type": "food"}
    )
    assert r.status_code == 201


async def test_activation_extends_current_period(
    client: httpx.AsyncClient, app: Any, auth_user_id: uuid.UUID
) -> None:
    from sqlalchemy import select

    await onboard(client)
    await client.post("/me/subscription/trial")
    trial_end = (await client.get("/me/subscription")).json()["current_period_end"]
    async with get_sessionmaker()() as session:
        user = await session.scalar(select(User).where(User.auth_user_id == auth_user_id))
        assert user is not None
        plan = await subscriptions.activate(session, user, 1, "wave", "T-123")
        await session.commit()
    assert plan.status == "active"
    body = (await client.get("/me/subscription")).json()
    assert body["status"] == "active"
    # Le mois payé s'ajoute après la fin de l'essai.
    assert body["current_period_end"] > trial_end
