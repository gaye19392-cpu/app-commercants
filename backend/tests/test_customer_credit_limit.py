"""Plafond de crédit par client : réglé par le patron ou le gérant, jamais par un vendeur."""

import uuid

import httpx

from tests.helpers import change, onboard, pull_all, push
from tests.test_members import employee, hire  # noqa: F401  (fixture réutilisée)


async def _limit(client: httpx.AsyncClient, shop: uuid.UUID, cid: uuid.UUID) -> int | None:
    rows = [r for r in await pull_all(client, shop) if r["table"] == "customers"]
    limit: int | None = next(r["data"]["credit_limit"] for r in rows if r["id"] == str(cid))
    return limit


async def test_owner_sets_and_clears_the_limit(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    cid = uuid.uuid4()
    result = await push(client, shop, [change("customers", cid, name="Awa", credit_limit=30000)])
    assert result["accepted"], result
    assert await _limit(client, shop, cid) == 30000
    await push(client, shop, [change("customers", cid, name="Awa", credit_limit=None)])
    assert await _limit(client, shop, cid) is None
    bad = await push(client, shop, [change("customers", uuid.uuid4(), name="X", credit_limit=-1)])
    assert bad["accepted"] == [] and len(bad["rejected"]) == 1


async def test_seller_cannot_set_or_change_the_limit(
    client: httpx.AsyncClient,
    employee: httpx.AsyncClient,  # noqa: F811
) -> None:
    shop = await onboard(client)
    cid = uuid.uuid4()
    await push(client, shop, [change("customers", cid, name="Awa", credit_limit=30000)])
    await hire(client, employee, shop)
    # Le vendeur renvoie la fiche (nouveau numéro) avec un plafond changé : le plafond reste.
    result = await push(
        employee,
        shop,
        [change("customers", cid, name="Awa", phone="+221771234567", credit_limit=900000)],
    )
    assert result["accepted"], result
    assert await _limit(client, shop, cid) == 30000
    # Nouveau client créé par le vendeur : pas de plafond.
    new = uuid.uuid4()
    await push(employee, shop, [change("customers", new, name="Omar", credit_limit=500)])
    assert await _limit(client, shop, new) is None


async def test_manager_sets_the_limit(
    client: httpx.AsyncClient,
    employee: httpx.AsyncClient,  # noqa: F811
) -> None:
    shop = await onboard(client)
    cid = uuid.uuid4()
    await push(client, shop, [change("customers", cid, name="Awa")])
    await hire(client, employee, shop, role="manager")
    await push(employee, shop, [change("customers", cid, name="Awa", credit_limit=20000)])
    assert await _limit(client, shop, cid) == 20000
