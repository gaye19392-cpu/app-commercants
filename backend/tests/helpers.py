"""Fonctions utilitaires des tests d'API."""

import uuid
from typing import Any

import httpx

DEVICE = "device-test-0001"


async def onboard(client: httpx.AsyncClient, name: str = "Boutique Moussa") -> uuid.UUID:
    """Connexion + création de boutique, comme le fait l'onboarding du téléphone."""
    r = await client.post("/me/bootstrap")
    assert r.status_code in (200, 201), r.text
    shop_id = uuid.uuid4()
    r = await client.post(
        "/shops", json={"id": str(shop_id), "name": name, "activity_type": "food"}
    )
    assert r.status_code == 201, r.text
    return shop_id


def change(
    table: str, row_id: uuid.UUID | None = None, op: str = "upsert", **kw: Any
) -> dict[str, Any]:
    base_version = kw.pop("base_version", None)
    fields = kw.pop("fields", None)
    out: dict[str, Any] = {"table": table, "op": op, "id": str(row_id or uuid.uuid4()), "data": kw}
    if base_version is not None:
        out["base_version"] = base_version
    if fields is not None:
        out["fields"] = fields
    return out


async def push(
    client: httpx.AsyncClient,
    shop_id: uuid.UUID,
    changes: list[dict[str, Any]],
    batch_id: uuid.UUID | None = None,
    device_id: str = DEVICE,
) -> dict[str, Any]:
    r = await client.post(
        "/sync/push",
        json={
            "batch_id": str(batch_id or uuid.uuid4()),
            "shop_id": str(shop_id),
            "device_id": device_id,
            "changes": changes,
        },
    )
    assert r.status_code == 200, r.text
    return r.json()  # type: ignore[no-any-return]


async def pull_all(
    client: httpx.AsyncClient, shop_id: uuid.UUID, cursor: int = 0
) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    while True:
        r = await client.get("/sync/pull", params={"shop_id": str(shop_id), "cursor": cursor})
        assert r.status_code == 200, r.text
        body = r.json()
        rows += body["changes"]
        cursor = body["next_cursor"]
        if not body["has_more"]:
            return rows


async def row(
    client: httpx.AsyncClient, shop_id: uuid.UUID, table: str, row_id: uuid.UUID
) -> dict[str, Any]:
    """Dernier état d'une ligne vu par la synchronisation."""
    matches = [
        r for r in await pull_all(client, shop_id) if r["table"] == table and r["id"] == str(row_id)
    ]
    assert matches, f"{table} {row_id} absent du pull"
    return matches[-1]["data"]  # type: ignore[no-any-return]
