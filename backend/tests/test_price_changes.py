"""Prix d'achat qui changent : historique immuable, patron et gérant seulement."""

import uuid
from typing import Any

import httpx

from tests.helpers import change, onboard, pull_all, push
from tests.test_members import employee, hire  # noqa: F401  (fixture réutilisée)


async def _product(client: httpx.AsyncClient, shop: uuid.UUID) -> uuid.UUID:
    pid = uuid.uuid4()
    result = await push(
        client,
        shop,
        [change("products", pid, name="Sucre 1 kg", buy_price=1200, sell_price=1500)],
    )
    assert result["accepted"], result
    return pid


def _price(pid: uuid.UUID, **values: Any) -> dict[str, Any]:
    row: dict[str, Any] = {
        "product_id": str(pid),
        "old_buy": 1200,
        "new_buy": 1350,
        "old_sell": 1500,
        "new_sell": 1500,
        "source": "restock",
        "changed_at": "2026-12-21T10:00:00Z",
    }
    row.update(values)
    return change("price_changes", **row)


async def test_price_change_roundtrip_and_immutable(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    pid = await _product(client, shop)
    supplier = uuid.uuid4()
    await push(client, shop, [change("suppliers", supplier, name="Grossiste Ndiaye")])
    row = _price(pid, supplier_id=str(supplier))
    result = await push(client, shop, [row])
    assert len(result["accepted"]) == 1, result
    rows = [r for r in await pull_all(client, shop) if r["table"] == "price_changes"]
    assert rows[0]["data"]["new_buy"] == 1350
    assert rows[0]["data"]["supplier_id"] == str(supplier)
    # Historique : un nouvel envoi (reprise après coupure) ne modifie rien.
    await push(client, shop, [{**row, "data": {**row["data"], "new_buy": 1400}}])
    rows = [r for r in await pull_all(client, shop) if r["table"] == "price_changes"]
    assert [r["data"]["new_buy"] for r in rows] == [1350]


async def test_invalid_price_changes_are_rejected(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    pid = await _product(client, shop)
    result = await push(
        client,
        shop,
        [
            _price(pid, new_buy=1200),  # rien n'a changé
            _price(pid, new_buy=-5),
            _price(pid, source="other"),
            _price(uuid.uuid4()),
        ],
    )
    assert result["accepted"] == [] and len(result["rejected"]) == 4


async def test_seller_never_sees_price_changes(
    client: httpx.AsyncClient,
    employee: httpx.AsyncClient,  # noqa: F811
) -> None:
    shop = await onboard(client)
    pid = await _product(client, shop)
    await push(client, shop, [_price(pid)])
    await hire(client, employee, shop)
    assert "price_changes" not in {r["table"] for r in await pull_all(employee, shop)}
    result = await push(employee, shop, [_price(pid, new_buy=1400)])
    assert [r["code"] for r in result["rejected"]] == ["forbidden_role"]


async def test_manager_records_price_changes(
    client: httpx.AsyncClient,
    employee: httpx.AsyncClient,  # noqa: F811
) -> None:
    shop = await onboard(client)
    pid = await _product(client, shop)
    await hire(client, employee, shop, role="manager")
    result = await push(employee, shop, [_price(pid)])
    assert len(result["accepted"]) == 1, result
    assert "price_changes" in {r["table"] for r in await pull_all(employee, shop)}
