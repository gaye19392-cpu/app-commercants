"""Notifications push : message, commande, changement d'état, jetons invalides."""

import uuid
from collections.abc import Iterator
from typing import Any

import httpx
import pytest

from app.services import push
from app.services.push import PushMessage
from tests.test_marketplace import publish, user


class Recorder:
    def __init__(self) -> None:
        self.sent: list[tuple[list[str], PushMessage]] = []
        self.unregistered: set[str] = set()

    async def send(self, tokens: list[str], message: PushMessage) -> list[str]:
        self.sent.append((tokens, message))
        return [t for t in tokens if t in self.unregistered]


@pytest.fixture
def recorder() -> Iterator[Recorder]:
    rec = Recorder()
    push.use_sender(rec)
    yield rec


async def device(client: httpx.AsyncClient, token: str | None) -> None:
    body: dict[str, Any] = {
        "id": f"dev-{uuid.uuid4().hex[:12]}",
        "platform": "ios",
        "app_version": "1.0.0",
    }
    if token:
        body["push_token"] = token
    assert (await client.put("/me/devices", json=body)).status_code == 200


async def test_message_and_order_notifications(app: Any, recorder: Recorder) -> None:
    async with user(app, phone=True) as seller, user(app, name="Fatou Sarr") as buyer:
        seller_token = f"ExponentPushToken[{uuid.uuid4().hex[:10]}]"
        buyer_token = f"ExponentPushToken[{uuid.uuid4().hex[:10]}]"
        await device(seller, seller_token)
        await device(buyer, buyer_token)
        listing_id = await publish(seller)

        conv = (await buyer.post(f"/marketplace/listings/{listing_id}/conversation")).json()
        msg = {"id": str(uuid.uuid4()), "body": "Bonjour, toujours disponible ?"}
        await buyer.post(f"/marketplace/conversations/{conv['id']}/messages", json=msg)
        await push.wait_idle()
        tokens, message = recorder.sent[-1]
        assert tokens == [seller_token]
        assert (message.title, message.body) == ("Fatou", "Bonjour, toujours disponible ?")
        assert message.data == {"type": "message", "conversation_id": conv["id"]}

        order = {
            "id": str(uuid.uuid4()),
            "payment_method": "cash_on_delivery",
            "delivery_address": "Parcelles 15",
            "phone": "771234567",
        }
        await buyer.post(f"/marketplace/listings/{listing_id}/orders", json=order)
        await push.wait_idle()
        tokens, message = recorder.sent[-1]
        assert tokens == [seller_token] and message.title == "Nouvelle commande"
        assert message.body == "Sac à main en wax · 20 500 F"

        await seller.post(f"/marketplace/orders/{order['id']}/status", json={"status": "confirmed"})
        await push.wait_idle()
        tokens, message = recorder.sent[-1]
        assert tokens == [buyer_token] and "confirmée" in message.body

        # Échec de l'action : rien n'est envoyé.
        count = len(recorder.sent)
        r = await buyer.post(
            f"/marketplace/orders/{order['id']}/status", json={"status": "completed"}
        )
        assert r.status_code == 409
        await push.wait_idle()
        assert len(recorder.sent) == count


async def test_unregistered_token_is_forgotten(
    client: httpx.AsyncClient, app: Any, recorder: Recorder
) -> None:
    async with user(app, phone=True) as seller, user(app) as buyer:
        token = f"ExponentPushToken[{uuid.uuid4().hex[:10]}]"
        await device(seller, token)
        recorder.unregistered.add(token)
        listing_id = await publish(seller)
        conv = (await buyer.post(f"/marketplace/listings/{listing_id}/conversation")).json()
        await buyer.post(
            f"/marketplace/conversations/{conv['id']}/messages",
            json={"id": str(uuid.uuid4()), "body": "Salut"},
        )
        await push.wait_idle()
        assert len(recorder.sent) == 1
        await buyer.post(
            f"/marketplace/conversations/{conv['id']}/messages",
            json={"id": str(uuid.uuid4()), "body": "Encore"},
        )
        await push.wait_idle()
        assert len(recorder.sent) == 1  # jeton effacé : plus d'envoi


async def test_registering_without_token_keeps_it(client: httpx.AsyncClient, conn: Any) -> None:
    await client.post("/me/bootstrap")
    body = {"id": "dev-keep-0001", "platform": "android", "app_version": "1.0.0"}
    token = "ExponentPushToken[keep]"  # noqa: S105 - jeton fictif
    await client.put("/me/devices", json=body | {"push_token": token})
    await client.put("/me/devices", json=body | {"app_version": "1.0.1"})
    row = conn.execute("SELECT push_token FROM devices WHERE id = 'dev-keep-0001'").fetchone()
    assert row == (token,)
