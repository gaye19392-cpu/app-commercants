"""Dates de péremption : lots synchronisés, écrits par le patron et le gérant, vus du vendeur."""

import uuid

import httpx

from tests.helpers import change, onboard, pull_all, push
from tests.test_members import employee, hire  # noqa: F401  (fixture réutilisée)


async def _product(client: httpx.AsyncClient, shop: uuid.UUID) -> uuid.UUID:
    pid = uuid.uuid4()
    result = await push(
        client, shop, [change("products", pid, name="Lait caillé", sell_price=500, stock_qty=12)]
    )
    assert result["accepted"], result
    return pid


async def test_lot_roundtrip_and_removal(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    pid, lot = await _product(client, shop), uuid.uuid4()
    result = await push(
        client,
        shop,
        [change("product_lots", lot, product_id=str(pid), qty=12, expires_on="2026-12-28")],
    )
    assert len(result["accepted"]) == 1, result
    rows = [r for r in await pull_all(client, shop) if r["table"] == "product_lots"]
    assert rows[0]["data"]["expires_on"] == "2026-12-28"
    assert rows[0]["data"]["qty"] == 12
    # Lot retiré : supprimé (deleted_at), redescend aux autres téléphones.
    result = await push(client, shop, [change("product_lots", lot, op="delete")])
    assert not result["rejected"], result
    rows = [r for r in await pull_all(client, shop) if r["table"] == "product_lots"]
    assert rows[0]["data"]["deleted_at"] is not None


async def test_invalid_lots_are_rejected(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    pid = await _product(client, shop)
    result = await push(
        client,
        shop,
        [
            change("product_lots", product_id=str(pid), qty=0, expires_on="2026-12-28"),
            change("product_lots", product_id=str(pid), qty=5),
            change("product_lots", product_id=str(uuid.uuid4()), qty=5, expires_on="2026-12-28"),
        ],
    )
    assert result["accepted"] == [] and len(result["rejected"]) == 3


async def test_seller_sees_lots_but_cannot_write(
    client: httpx.AsyncClient,
    employee: httpx.AsyncClient,  # noqa: F811
) -> None:
    shop = await onboard(client)
    pid = await _product(client, shop)
    await push(
        client,
        shop,
        [change("product_lots", product_id=str(pid), qty=3, expires_on="2026-12-28")],
    )
    await hire(client, employee, shop)
    assert "product_lots" in {r["table"] for r in await pull_all(employee, shop)}
    result = await push(
        employee,
        shop,
        [change("product_lots", product_id=str(pid), qty=3, expires_on="2026-12-30")],
    )
    assert [r["code"] for r in result["rejected"]] == ["forbidden_role"]


async def test_manager_writes_lots(
    client: httpx.AsyncClient,
    employee: httpx.AsyncClient,  # noqa: F811
) -> None:
    shop = await onboard(client)
    pid = await _product(client, shop)
    await hire(client, employee, shop, role="manager")
    result = await push(
        employee,
        shop,
        [change("product_lots", product_id=str(pid), qty=3, expires_on="2026-12-30")],
    )
    assert len(result["accepted"]) == 1, result
