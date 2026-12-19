"""Devis et factures : synchronisés pour le patron et le gérant, jamais pour le vendeur."""

import json
import uuid
from typing import Any

import httpx

from tests.helpers import change, onboard, pull_all, push
from tests.test_members import employee, hire  # noqa: F401  (fixture réutilisée)

NOW = "2026-12-19T09:00:00Z"
ITEMS = json.dumps([{"productId": None, "label": "Pose d'étagères", "qty": 2, "unitPrice": 15000}])


def invoice(**kw: Any) -> dict[str, Any]:
    return {
        "kind": "quote",
        "number": "D-2026-0001",
        "customer_name": "Hôtel Teranga",
        "items": ITEMS,
        "total": 30000,
        "issued_on": "2026-12-19",
        "due_on": "2027-01-18",
        **kw,
    }


async def test_quote_created_then_accepted(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    quote, sale = uuid.uuid4(), uuid.uuid4()
    result = await push(client, shop, [change("invoices", quote, **invoice())])
    assert len(result["accepted"]) == 1, result
    # Le client accepte : vente enregistrée, devis lié et terminé.
    result = await push(
        client,
        shop,
        [
            change("sales", sale, total=30000, payment_method="wave", sold_at=NOW),
            change(
                "invoices",
                quote,
                status="done",
                sale_id=str(sale),
                base_version=1,
                fields=["status", "sale_id"],
            ),
        ],
    )
    assert len(result["accepted"]) == 2 and not result["rejected"], result
    row = next(r for r in await pull_all(client, shop) if r["table"] == "invoices")["data"]
    assert (row["status"], row["sale_id"], json.loads(row["items"])[0]["qty"]) == (
        "done",
        str(sale),
        2,
    )


async def test_invalid_invoices_are_rejected(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    result = await push(
        client,
        shop,
        [
            change("invoices", **invoice(kind="bill")),
            change("invoices", **invoice(due_on="2026-12-01")),
            change("invoices", **invoice(total=-5)),
            change("invoices", **invoice(customer_id=str(uuid.uuid4()))),
        ],
    )
    assert result["accepted"] == [] and len(result["rejected"]) == 4
    assert result["rejected"][3]["code"] == "unknown_reference"


async def test_seller_neither_receives_nor_writes_invoices(
    client: httpx.AsyncClient,
    employee: httpx.AsyncClient,  # noqa: F811
) -> None:
    shop = await onboard(client)
    await push(client, shop, [change("invoices", **invoice())])
    await hire(client, employee, shop)
    assert "invoices" not in {r["table"] for r in await pull_all(employee, shop)}
    result = await push(employee, shop, [change("invoices", **invoice(number="D-2026-0002"))])
    assert [r["code"] for r in result["rejected"]] == ["forbidden_role"]


async def test_manager_works_with_invoices(
    client: httpx.AsyncClient,
    employee: httpx.AsyncClient,  # noqa: F811
) -> None:
    shop = await onboard(client)
    await hire(client, employee, shop, role="manager")
    result = await push(employee, shop, [change("invoices", **invoice(kind="invoice"))])
    assert len(result["accepted"]) == 1, result
    assert "invoices" in {r["table"] for r in await pull_all(client, shop)}
