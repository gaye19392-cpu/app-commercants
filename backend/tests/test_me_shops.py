"""Profil, consentement, appareils, boutiques."""

import uuid

import httpx

from tests.conftest import make_token
from tests.helpers import onboard


async def test_update_preferences(client: httpx.AsyncClient) -> None:
    await client.post("/me/bootstrap")
    r = await client.patch(
        "/me", json={"language": "wo", "usage_mode": "voice", "main_difficulty": "debts"}
    )
    assert r.status_code == 200
    assert (r.json()["language"], r.json()["usage_mode"], r.json()["main_difficulty"]) == (
        "wo",
        "voice",
        "debts",
    )


async def test_invalid_preference_returns_validation_error(client: httpx.AsyncClient) -> None:
    await client.post("/me/bootstrap")
    r = await client.patch("/me", json={"language": "en"})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "validation_error"
    assert r.json()["error"]["details"]["fields"][0]["field"] == "language"


async def test_unknown_fields_are_refused(client: httpx.AsyncClient) -> None:
    await client.post("/me/bootstrap")
    r = await client.patch("/me", json={"auth_user_id": str(uuid.uuid4())})
    assert r.status_code == 422


async def test_consent_is_timestamped_and_versioned(client: httpx.AsyncClient) -> None:
    boot = (await client.post("/me/bootstrap")).json()
    r = await client.post("/me/consent", json={"version": "1999-01", "accepted": True})
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "consent_outdated"

    r = await client.post(
        "/me/consent", json={"version": boot["consent_version"], "accepted": True}
    )
    assert r.status_code == 200
    assert r.json()["consent_at"] is not None
    assert r.json()["consent_required"] is False


async def test_register_device_twice_updates_it(client: httpx.AsyncClient) -> None:
    await client.post("/me/bootstrap")
    device = {"id": "android-abc12345", "platform": "android", "app_version": "1.0.0"}
    assert (await client.put("/me/devices", json=device)).status_code == 200
    r = await client.put("/me/devices", json=device | {"app_version": "1.0.1"})
    assert r.json()["app_version"] == "1.0.1"


async def test_device_of_another_user_cannot_be_taken(
    client: httpx.AsyncClient, anon_client: httpx.AsyncClient
) -> None:
    await client.post("/me/bootstrap")
    device = {"id": "android-shared1", "platform": "android"}
    await client.put("/me/devices", json=device)
    other = {"Authorization": f"Bearer {make_token()}"}
    await anon_client.post("/api/v1/me/bootstrap", headers=other)
    r = await anon_client.put("/api/v1/me/devices", json=device, headers=other)
    assert r.status_code == 409


async def test_create_shop_is_idempotent(client: httpx.AsyncClient) -> None:
    await client.post("/me/bootstrap")
    payload = {
        "id": str(uuid.uuid4()),
        "name": "Boutique Moussa",
        "activity_type": "food",
        "zone": "Médina",
        "city": "Dakar",
    }
    first = await client.post("/shops", json=payload)
    second = await client.post("/shops", json=payload)
    assert (first.status_code, second.status_code) == (201, 200)
    assert first.json()["id"] == second.json()["id"]
    assert first.json()["slug"].startswith("boutique-moussa-")
    assert len((await client.get("/shops")).json()) == 1
    boot = (await client.post("/me/bootstrap")).json()
    assert [s["name"] for s in boot["shops"]] == ["Boutique Moussa"]


async def test_shop_location_is_approximate(client: httpx.AsyncClient) -> None:
    await client.post("/me/bootstrap")
    r = await client.post(
        "/shops",
        json={
            "id": str(uuid.uuid4()),
            "name": "Boutique",
            "activity_type": "food",
            "latitude": 14.693712,
            "longitude": -17.447938,
        },
    )
    assert r.status_code == 201
    assert (r.json()["latitude"], r.json()["longitude"]) == (14.695, -17.45)


async def test_update_shop(client: httpx.AsyncClient) -> None:
    shop_id = await onboard(client)
    r = await client.patch(f"/shops/{shop_id}", json={"name": "Chez Moussa", "employees_count": 2})
    assert r.status_code == 200
    assert r.json()["name"] == "Chez Moussa"
    assert r.json()["employees_count"] == 2
    assert r.json()["version"] == 2


async def test_cannot_see_or_take_another_users_shop(
    client: httpx.AsyncClient, anon_client: httpx.AsyncClient
) -> None:
    shop_id = await onboard(client)
    other = {"Authorization": f"Bearer {make_token()}"}
    await anon_client.post("/api/v1/me/bootstrap", headers=other)
    r = await anon_client.get(f"/api/v1/shops/{shop_id}", headers=other)
    assert r.status_code == 404
    r = await anon_client.post(
        "/api/v1/shops",
        json={"id": str(shop_id), "name": "Pirate", "activity_type": "food"},
        headers=other,
    )
    assert r.status_code == 409


async def test_shop_profile_fields_and_logo(client: httpx.AsyncClient) -> None:
    shop_id = await onboard(client)
    logo = "data:image/jpeg;base64,/9j/4AAQSkZJRg=="
    r = await client.patch(
        f"/shops/{shop_id}",
        json={
            "address": "Marché Sandaga, cantine 12",
            "email": "boutique@example.com",
            "ninea": "012345678",
            "rccm": "SN-DKR-2026-A-123",
            "logo": logo,
        },
    )
    assert r.status_code == 200
    body = r.json()
    assert (body["address"], body["email"], body["ninea"], body["rccm"], body["logo"]) == (
        "Marché Sandaga, cantine 12",
        "boutique@example.com",
        "012345678",
        "SN-DKR-2026-A-123",
        logo,
    )
    # Champ vidé : effacé.
    r = await client.patch(f"/shops/{shop_id}", json={"logo": "", "email": ""})
    assert (r.json()["logo"], r.json()["email"]) == (None, None)


async def test_shop_logo_and_email_are_validated(client: httpx.AsyncClient) -> None:
    shop_id = await onboard(client)
    for bad in (
        {"logo": "https://exemple.com/logo.png"},
        {"logo": "data:image/svg+xml;base64,PHN2Zz4="},
        {"logo": "data:image/jpeg;base64," + "A" * 90_000},
        {"email": "pas-un-email"},
    ):
        r = await client.patch(f"/shops/{shop_id}", json=bad)
        assert r.status_code == 422, bad
