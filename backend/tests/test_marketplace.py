"""Module 12 · Marketplace : publication, exploration, discussion, commande, signalement."""

import base64
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

import httpx

from tests.conftest import make_token

JPEG = b"\xff\xd8\xff\xe0" + b"0" * 2000


@asynccontextmanager
async def user(
    app: Any, phone: bool = False, name: str = "Awa Ndiaye"
) -> AsyncIterator[httpx.AsyncClient]:
    """Utilisateur distinct (numéro et e-mail uniques : la base de test est partagée)."""
    uid = uuid.uuid4()
    claims: dict[str, Any] = {"user_metadata": {"full_name": name}, "email": f"{uid}@example.com"}
    if phone:
        claims |= {
            "phone": f"2217{uid.int % 10**8:08d}",
            "app_metadata": {"provider": "phone", "providers": ["phone"]},
        }
    token = make_token(uid, **claims)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://test/api/v1",
        headers={"Authorization": f"Bearer {token}"},
    ) as c:
        assert (await c.post("/me/bootstrap")).status_code == 201
        yield c


def listing(**kw: Any) -> dict[str, Any]:
    return {
        "title": "Sac à main en wax",
        "category": "fashion",
        "condition": "new",
        "description": "Sac neuf, fait à Dakar.",
        "price": 18000,
        "delivery_fee": 2500,
        "city": "Dakar",
        "zone": "Parcelles Assainies",
    } | kw


async def publish(seller: httpx.AsyncClient, **kw: Any) -> str:
    photo = await seller.post("/marketplace/photos", json={"data": base64.b64encode(JPEG).decode()})
    assert photo.status_code == 201, photo.text
    listing_id = str(uuid.uuid4())
    r = await seller.put(
        f"/marketplace/listings/{listing_id}",
        json=listing(photo_ids=[photo.json()["id"]], publish=True, legal_confirmed=True, **kw),
    )
    assert r.status_code == 200, r.text
    return listing_id


async def test_publish_browse_and_detail(app: Any) -> None:
    async with user(app, phone=True) as seller, user(app, name="Fatou Sarr") as buyer:
        draft_id = str(uuid.uuid4())
        r = await seller.put(f"/marketplace/listings/{draft_id}", json=listing(publish=True))
        assert r.status_code == 422
        assert r.json()["error"]["code"] == "legal_confirmation_required"
        r = await seller.put(
            f"/marketplace/listings/{draft_id}", json=listing(title="Chaise en bois")
        )
        assert r.json()["status"] == "draft"

        listing_id = await publish(seller)
        page = (await buyer.get("/marketplace/listings", params={"q": "wax"})).json()
        ids = [item["id"] for item in page["items"]]
        assert listing_id in ids and draft_id not in ids
        assert (await buyer.get(f"/marketplace/listings/{draft_id}")).status_code == 404

        detail = (await buyer.get(f"/marketplace/listings/{listing_id}")).json()
        assert detail["is_mine"] is False and detail["views"] == 1
        assert detail["seller"]["phone_verified"] is True
        assert detail["seller"]["name"] == "Awa"
        assert "phone" not in str(detail["seller"]).lower().replace("phone_verified", "")
        photo = await buyer.get(detail["photos"][0].removeprefix("/api/v1"))
        assert photo.status_code == 200 and photo.headers["content-type"] == "image/jpeg"

        space = (await seller.get("/marketplace/me")).json()
        assert space["stats"]["active"] == 1 and space["stats"]["drafts"] == 1

        r = await seller.post(f"/marketplace/listings/{listing_id}/status", json={"status": "sold"})
        assert r.json()["status"] == "sold"
        page = (await buyer.get("/marketplace/listings", params={"category": "fashion"})).json()
        assert listing_id not in [item["id"] for item in page["items"]]


async def test_photo_validation(client: httpx.AsyncClient) -> None:
    await client.post("/me/bootstrap")
    r = await client.post(
        "/marketplace/photos", json={"data": base64.b64encode(b"GIF89a....").decode()}
    )
    assert r.status_code == 422
    big = JPEG + b"0" * (300 * 1024)
    r = await client.post("/marketplace/photos", json={"data": base64.b64encode(big).decode()})
    assert r.status_code == 413
    r = await client.post("/marketplace/photos", json={"data": "pas du base64 !"})
    assert r.status_code == 422


async def test_conversation_phone_shared_only_on_request(app: Any) -> None:
    async with (
        user(app, phone=True) as seller,
        user(app, phone=True, name="Fatou Sarr") as buyer,
    ):
        listing_id = await publish(seller)
        assert (
            await seller.post(f"/marketplace/listings/{listing_id}/conversation")
        ).status_code == 409

        conv = (await buyer.post(f"/marketplace/listings/{listing_id}/conversation")).json()
        again = (await buyer.post(f"/marketplace/listings/{listing_id}/conversation")).json()
        assert conv["id"] == again["id"] and conv["my_role"] == "buyer"
        assert conv["other_phone"] is None

        msg = {"id": str(uuid.uuid4()), "body": "Bonjour, le sac est-il disponible ?"}
        assert (
            await buyer.post(f"/marketplace/conversations/{conv['id']}/messages", json=msg)
        ).status_code == 201
        assert (
            await buyer.post(f"/marketplace/conversations/{conv['id']}/messages", json=msg)
        ).status_code == 201

        inbox = (await seller.get("/marketplace/conversations")).json()
        assert inbox[0]["unread"] is True and inbox[0]["other_name"] == "Fatou"
        thread = (await seller.get(f"/marketplace/conversations/{conv['id']}")).json()
        assert [m["body"] for m in thread["messages"]] == ["Bonjour, le sac est-il disponible ?"]
        assert thread["messages"][0]["mine"] is False
        assert (await seller.get("/marketplace/conversations")).json()[0]["unread"] is False

        shared = (await seller.post(f"/marketplace/conversations/{conv['id']}/share-phone")).json()
        assert shared["my_phone_shared"] is True
        seen = (await buyer.get(f"/marketplace/conversations/{conv['id']}")).json()["conversation"]
        seller_phone = (await seller.get("/me")).json()["phone"]
        assert seen["other_phone"] == seller_phone and seller_phone.startswith("+2217")

    async with user(app, name="Intrus") as stranger:
        r = await stranger.get(f"/marketplace/conversations/{conv['id']}")
        assert r.status_code == 404


async def test_order_cash_on_delivery_lifecycle(app: Any) -> None:
    async with user(app, phone=True) as seller, user(app, name="Fatou Sarr") as buyer:
        listing_id = await publish(seller)
        order = {
            "id": str(uuid.uuid4()),
            "payment_method": "online",
            "delivery_address": "Parcelles, unité 15",
            "phone": "+221 76 000 00 00",
        }
        r = await buyer.post(f"/marketplace/listings/{listing_id}/orders", json=order)
        assert r.status_code == 409 and r.json()["error"]["code"] == "online_payment_unavailable"

        order["payment_method"] = "cash_on_delivery"
        r = await buyer.post(f"/marketplace/listings/{listing_id}/orders", json=order)
        assert r.status_code == 201
        assert (r.json()["price"], r.json()["delivery_fee"], r.json()["total"]) == (
            18000,
            2500,
            20500,
        )
        assert (
            await buyer.post(f"/marketplace/listings/{listing_id}/orders", json=order)
        ).status_code == 200

        order_id = order["id"]
        r = await buyer.post(f"/marketplace/orders/{order_id}/status", json={"status": "confirmed"})
        assert r.status_code == 409
        sold = (await seller.get("/marketplace/orders")).json()["sold"]
        assert sold[0]["buyer_phone"] == "+221760000000"
        assert (await seller.get("/marketplace/me")).json()["stats"]["orders_to_handle"] == 1

        for status in ("confirmed", "completed"):
            r = await seller.post(f"/marketplace/orders/{order_id}/status", json={"status": status})
            assert r.json()["status"] == status
        assert (await buyer.get(f"/marketplace/listings/{listing_id}")).json()["status"] == "sold"
        r = await buyer.post(
            f"/marketplace/listings/{listing_id}/orders", json=order | {"id": str(uuid.uuid4())}
        )
        assert r.json()["error"]["code"] == "listing_unavailable"


async def test_three_reports_hide_listing(app: Any) -> None:
    async with user(app, phone=True) as seller:
        listing_id = await publish(seller)
        assert (
            await seller.post(f"/marketplace/listings/{listing_id}/report", json={"reason": "scam"})
        ).status_code == 404
        for i in range(3):
            async with user(app, name=f"Client {i}") as reporter:
                r = await reporter.post(
                    f"/marketplace/listings/{listing_id}/report", json={"reason": "scam"}
                )
                assert r.status_code == 204
                await reporter.post(
                    f"/marketplace/listings/{listing_id}/report", json={"reason": "scam"}
                )
        assert (await seller.get(f"/marketplace/listings/{listing_id}")).json()[
            "status"
        ] == "removed"


async def test_block_stops_messages_orders_and_hides_listings(app: Any) -> None:
    async with (
        user(app, phone=True) as seller,
        user(app, phone=True, name="Fatou Sarr") as buyer,
    ):
        listing_id = await publish(seller)
        conv = (await buyer.post(f"/marketplace/listings/{listing_id}/conversation")).json()
        conv_url = f"/marketplace/conversations/{conv['id']}"
        assert conv["can_write"] is True and conv["blocked_by_me"] is False
        await seller.post(f"{conv_url}/share-phone")

        blocked = (await buyer.post(f"{conv_url}/block")).json()
        assert blocked["blocked_by_me"] is True and blocked["can_write"] is False
        assert blocked["other_phone"] is None  # plus de numéro partagé visible

        # Ni l'un ni l'autre ne peut plus écrire.
        for c in (buyer, seller):
            r = await c.post(
                f"{conv_url}/messages", json={"id": str(uuid.uuid4()), "body": "Bonjour"}
            )
            assert r.status_code == 403 and r.json()["error"]["code"] == "blocked"
        seen = (await seller.get(conv_url)).json()["conversation"]
        assert seen["can_write"] is False and seen["blocked_by_me"] is False

        # Les annonces du vendeur bloqué disparaissent pour l'acheteur, pas pour les autres.
        ids = [i["id"] for i in (await buyer.get("/marketplace/listings")).json()["items"]]
        assert listing_id not in ids
        async with user(app, name="Moussa") as other:
            ids = [i["id"] for i in (await other.get("/marketplace/listings")).json()["items"]]
            assert listing_id in ids

        order = {
            "id": str(uuid.uuid4()),
            "payment_method": "cash_on_delivery",
            "delivery_address": "Parcelles, unité 15",
            "phone": "+221 76 000 00 00",
        }
        r = await buyer.post(f"/marketplace/listings/{listing_id}/orders", json=order)
        assert r.json()["error"]["code"] == "listing_unavailable"

        # Le vendeur ne peut pas ouvrir de nouvelle discussion avec l'acheteur non plus.
        other_listing = await publish(buyer)
        r = await seller.post(f"/marketplace/listings/{other_listing}/conversation")
        assert r.status_code == 403

        # Débloquer rétablit l'échange.
        unblocked = (await buyer.delete(f"{conv_url}/block")).json()
        assert unblocked["can_write"] is True and unblocked["blocked_by_me"] is False
        r = await seller.post(f"{conv_url}/messages", json={"id": str(uuid.uuid4()), "body": "Ok"})
        assert r.status_code == 201


async def test_report_user_records_and_blocks(app: Any) -> None:
    from sqlalchemy import select

    from app.db.session import get_sessionmaker
    from app.models import UserBlock, UserReport

    async with (
        user(app, phone=True) as seller,
        user(app, phone=True, name="Fatou Sarr") as buyer,
    ):
        listing_id = await publish(seller)
        conv = (await buyer.post(f"/marketplace/listings/{listing_id}/conversation")).json()
        url = f"/marketplace/conversations/{conv['id']}/report"

        assert (await seller.post(url, json={"reason": "spam"})).status_code == 422
        r = await seller.post(url, json={"reason": "harassment"})
        assert r.status_code == 200 and r.json()["blocked_by_me"] is True
        # Deux fois : un seul signalement enregistré.
        assert (await seller.post(url, json={"reason": "scam"})).status_code == 200

        async with get_sessionmaker()() as session:
            reports = list(
                await session.scalars(
                    select(UserReport).where(UserReport.conversation_id == uuid.UUID(conv["id"]))
                )
            )
            assert len(reports) == 1 and reports[0].reason == "harassment"
            block = await session.scalar(
                select(UserBlock).where(UserBlock.blocked_id == reports[0].reported_id)
            )
            assert block is not None

        # Signaler sans bloquer.
        async with user(app, name="Moussa") as third:
            conv2 = (await third.post(f"/marketplace/listings/{listing_id}/conversation")).json()
            r = await seller.post(
                f"/marketplace/conversations/{conv2['id']}/report",
                json={"reason": "inappropriate", "block": False},
            )
            assert r.json()["blocked_by_me"] is False and r.json()["can_write"] is True

    async with user(app, name="Intrus") as stranger:
        assert (await stranger.post(url, json={"reason": "other"})).status_code == 404


async def test_browse_others_only_for_the_home_screen(app: Any) -> None:
    async with user(app, phone=True) as seller, user(app, phone=True, name="Fatou Sarr") as other:
        mine = await publish(seller, title="Mon propre sac")
        theirs = await publish(other, title="Sac de Fatou")
        everything = [i["id"] for i in (await seller.get("/marketplace/listings")).json()["items"]]
        assert mine in everything and theirs in everything
        page = (
            await seller.get("/marketplace/listings", params={"others": "true", "limit": 8})
        ).json()
        ids = [i["id"] for i in page["items"]]
        assert theirs in ids and mine not in ids
        assert len(page["items"]) <= 8
        assert (await seller.get("/marketplace/listings", params={"limit": 0})).status_code == 422
