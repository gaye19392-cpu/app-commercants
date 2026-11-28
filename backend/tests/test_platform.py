"""Socle : santé, erreurs normalisées, identifiant de requête, gzip, limitation du débit."""

import gzip
import json
import uuid

import httpx
import pytest

from app.core.errors import AppError
from app.core.rate_limit import _check
from tests.helpers import change, onboard


async def test_health(anon_client: httpx.AsyncClient) -> None:
    r = await anon_client.get("/health")
    assert r.json()["status"] == "ok"
    assert len(r.headers["X-Request-ID"]) >= 8


async def test_unknown_route_uses_error_format(anon_client: httpx.AsyncClient) -> None:
    r = await anon_client.get("/api/v1/nexiste-pas")
    assert r.status_code == 404
    assert r.json() == {"error": {"code": "not_found", "message": "Introuvable.", "details": {}}}


async def test_gzip_request_body_is_accepted(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    body = {
        "batch_id": str(uuid.uuid4()),
        "shop_id": str(shop),
        "device_id": "device-test-0001",
        "changes": [change("customers", name=f"Client {i}") for i in range(50)],
    }
    r = await client.post(
        "/sync/push",
        content=gzip.compress(json.dumps(body).encode()),
        headers={"Content-Encoding": "gzip", "Content-Type": "application/json"},
    )
    assert r.status_code == 200, r.text
    assert len(r.json()["accepted"]) == 50


async def test_gzip_bomb_is_refused(client: httpx.AsyncClient) -> None:
    bomb = gzip.compress(b"{" + b" " * (6 * 1024 * 1024) + b"}")
    r = await client.post(
        "/sync/push",
        content=bomb,
        headers={"Content-Encoding": "gzip", "Content-Type": "application/json"},
    )
    assert r.status_code == 413


async def test_rate_limit() -> None:
    key = f"user:{uuid.uuid4()}"
    await _check("2/minute", "test", key)
    await _check("2/minute", "test", key)
    with pytest.raises(AppError) as exc:
        await _check("2/minute", "test", key)
    assert exc.value.status_code == 429
    assert exc.value.details["retry_after"] >= 1
