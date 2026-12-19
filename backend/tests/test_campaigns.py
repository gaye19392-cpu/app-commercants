"""Messages groupés : accord « promos » du client et envois, patron et gérant seulement."""

import json
import uuid
from typing import Any

import httpx

from tests.helpers import change, onboard, pull_all, push
from tests.test_members import employee, hire  # noqa: F401  (fixture réutilisée)

NOW = "2026-12-19T09:00:00Z"


def campaign(recipients: list[dict[str, Any]] | None = None, **kw: Any) -> dict[str, Any]:
    return {
        "template": "promo",
        "channel": "whatsapp",
        "message": "Promo sur le riz parfumé : 2 200 F au lieu de 2 500 F jusqu'à dimanche.",
        "recipients": json.dumps(recipients or []),
        **kw,
    }


async def test_promo_consent_and_campaign_progress(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    awa, msg = uuid.uuid4(), uuid.uuid4()
    people = [{"id": str(awa), "name": "Awa", "phone": "+221771234567"}]
    result = await push(
        client,
        shop,
        [
            change(
                "customers",
                awa,
                name="Awa",
                phone="+221771234567",
                promo_consent=True,
                promo_consent_at=NOW,
            ),
            change("campaigns", msg, **campaign(people)),
        ],
    )
    assert len(result["accepted"]) == 2, result
    # Awa a reçu son message : le téléphone le note.
    result = await push(
        client,
        shop,
        [change("campaigns", msg, sent=json.dumps([str(awa)]), base_version=1, fields=["sent"])],
    )
    assert not result["rejected"], result
    rows = {r["table"]: r["data"] for r in await pull_all(client, shop)}
    assert rows["customers"]["promo_consent"] is True
    assert rows["customers"]["sms_consent"] is False
    assert json.loads(rows["campaigns"]["sent"]) == [str(awa)]
    assert rows["campaigns"]["greeting"] is True


async def test_invalid_campaigns_are_rejected(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    result = await push(
        client,
        shop,
        [
            change("campaigns", **campaign(template="spam")),
            change("campaigns", **campaign(channel="email")),
            change("campaigns", **campaign(message="")),
            change("campaigns", **campaign(message="x" * 1001)),
            change("campaigns", **campaign(product_id=str(uuid.uuid4()))),
        ],
    )
    assert result["accepted"] == [] and len(result["rejected"]) == 5
    assert result["rejected"][4]["code"] == "unknown_reference"


async def test_seller_neither_receives_nor_writes_campaigns(
    client: httpx.AsyncClient,
    employee: httpx.AsyncClient,  # noqa: F811
) -> None:
    shop = await onboard(client)
    await push(client, shop, [change("campaigns", **campaign())])
    await hire(client, employee, shop)
    assert "campaigns" not in {r["table"] for r in await pull_all(employee, shop)}
    result = await push(employee, shop, [change("campaigns", **campaign())])
    assert [r["code"] for r in result["rejected"]] == ["forbidden_role"]


async def test_manager_sends_campaigns(
    client: httpx.AsyncClient,
    employee: httpx.AsyncClient,  # noqa: F811
) -> None:
    shop = await onboard(client)
    await hire(client, employee, shop, role="manager")
    result = await push(employee, shop, [change("campaigns", **campaign(channel="sms"))])
    assert len(result["accepted"]) == 1, result
    assert "campaigns" in {r["table"] for r in await pull_all(client, shop)}
