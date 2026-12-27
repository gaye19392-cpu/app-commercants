"""Paiement en ligne (PayDunya simulé) : abonnement, commande du marketplace, IPN, retour."""

import hashlib
import uuid
from collections.abc import Iterator
from typing import Any
from urllib.parse import urlencode

import httpx
import pytest

from app.services import payment_providers as paydunya
from app.services.payment_providers import Checkout, Confirmation, Notification, form_fields
from tests.test_marketplace import publish, user

MASTER = "cle-principale-de-test"


class FakePayDunya:
    name = "paydunya"

    def __init__(self) -> None:
        self.status: dict[str, str] = {}
        self.amounts: dict[str, int] = {}
        self.created: list[dict[str, Any]] = []

    async def create_checkout(self, *, amount: int, **kw: Any) -> Checkout:
        token = f"test_{uuid.uuid4().hex[:10]}"
        self.status[token] = "pending"
        self.amounts[token] = amount
        self.created.append({"amount": amount, **kw})
        return Checkout(
            token=token, url=f"https://app.paydunya.com/sandbox-checkout/invoice/{token}"
        )

    async def confirm(self, token: str) -> Confirmation:
        return Confirmation(
            self.status[token], self.amounts[token], f"https://paydunya.com/receipt/{token}.pdf"
        )

    def read_notification(self, body: bytes, content_type: str) -> Notification | None:
        f = form_fields(body, content_type)
        if f.get("hash") != hashlib.sha512(MASTER.encode()).hexdigest():
            return None
        return Notification(token=f["invoice.token"])


@pytest.fixture
def fake() -> Iterator[FakePayDunya]:
    provider = FakePayDunya()
    paydunya.use_provider(provider)
    yield provider
    paydunya.use_provider(None)


def ipn_body(token: str, hash_: str | None = None) -> bytes:
    fields = {
        "data[hash]": hash_ or hashlib.sha512(MASTER.encode()).hexdigest(),
        "data[invoice][token]": token,
        "data[status]": "completed",  # jamais cru : l'état est redemandé à PayDunya
    }
    return urlencode(fields).encode()


async def ipn(anon: httpx.AsyncClient, token: str, hash_: str | None = None) -> int:
    r = await anon.post(
        "/api/v1/payments/paydunya/ipn",
        content=ipn_body(token, hash_),
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    return r.status_code


async def test_unavailable_without_keys(client: httpx.AsyncClient) -> None:
    await client.post("/me/bootstrap")
    assert (await client.get("/payments/config")).json()["enabled"] is False
    r = await client.post("/me/subscription/checkout", json={"months": 1})
    assert r.status_code == 409 and r.json()["error"]["code"] == "online_payment_unavailable"


async def test_subscription_paid_by_ipn_once(
    client: httpx.AsyncClient, anon_client: httpx.AsyncClient, fake: FakePayDunya
) -> None:
    await client.post("/me/bootstrap")
    r = await client.post("/me/subscription/checkout", json={"months": 12})
    assert r.status_code == 200
    body = r.json()
    assert body["amount"] == 20000 and "sandbox-checkout" in body["checkout_url"]
    assert fake.created[0]["callback_url"].endswith("/api/v1/payments/paydunya/ipn")
    token = body["checkout_url"].rsplit("/", 1)[1]

    # Faux hash : refusé, rien ne change.
    fake.status[token] = "completed"
    assert await ipn(anon_client, token, "faux") == 403
    assert (await client.get("/me/subscription")).json()["plan"] == "free"

    assert await ipn(anon_client, token) == 200
    assert await ipn(anon_client, token) == 200  # renvoyé deux fois : une seule activation
    sub = (await client.get("/me/subscription")).json()
    assert (sub["plan"], sub["status"]) == ("premium", "active")
    payment = (await client.get(f"/payments/{body['payment_id']}")).json()
    assert payment["status"] == "completed" and payment["receipt_url"].endswith(".pdf")
    assert payment["checkout_url"] is None


async def test_wrong_amount_is_refused(client: httpx.AsyncClient, fake: FakePayDunya) -> None:
    await client.post("/me/bootstrap")
    body = (await client.post("/me/subscription/checkout", json={"months": 1})).json()
    token = body["checkout_url"].rsplit("/", 1)[1]
    fake.status[token], fake.amounts[token] = "completed", 100
    assert (await client.get(f"/payments/{body['payment_id']}")).json()["status"] == "failed"
    assert (await client.get("/me/subscription")).json()["plan"] == "free"


async def test_marketplace_order_paid_online(
    app: Any, anon_client: httpx.AsyncClient, fake: FakePayDunya
) -> None:
    async with user(app, phone=True) as seller, user(app, name="Fatou Sarr") as buyer:
        listing_id = await publish(seller, accepts_online=True)
        order = {
            "id": str(uuid.uuid4()),
            "payment_method": "online",
            "delivery_address": "Parcelles, unité 15",
            "phone": "+221760000000",
        }
        r = await buyer.post(f"/marketplace/listings/{listing_id}/orders", json=order)
        assert r.status_code == 201, r.text
        out = r.json()
        assert out["status"] == "unpaid" and out["checkout_url"] and out["total"] == 20500
        assert [i["name"] for i in fake.created[0]["items"]] == ["Sac à main en wax", "Livraison"]
        # Pas encore payé : le vendeur ne voit rien.
        assert (await seller.get("/marketplace/orders")).json()["sold"] == []

        token = out["checkout_url"].rsplit("/", 1)[1]
        fake.status[token] = "completed"
        page = await anon_client.get("/paiement/retour", params={"token": token})
        assert page.status_code == 200 and "Paiement reçu" in page.text

        sold = (await seller.get("/marketplace/orders")).json()["sold"]
        assert sold[0]["status"] == "pending" and sold[0]["paid_online"] is True
        assert (await buyer.get("/marketplace/orders")).json()["bought"][0]["checkout_url"] is None


async def test_cancelled_payment_cancels_order(app: Any, fake: FakePayDunya) -> None:
    async with user(app, phone=True) as seller, user(app) as buyer:
        listing_id = await publish(seller, accepts_online=True, accepts_cash_on_delivery=False)
        order = {
            "id": str(uuid.uuid4()),
            "payment_method": "online",
            "delivery_address": "Dakar Plateau",
            "phone": "771234567",
        }
        out = (await buyer.post(f"/marketplace/listings/{listing_id}/orders", json=order)).json()
        fake.status[out["checkout_url"].rsplit("/", 1)[1]] = "cancelled"
        assert (await buyer.get(f"/payments/{out['payment_id']}")).json()["status"] == "cancelled"
        assert (await buyer.get("/marketplace/orders")).json()["bought"][0]["status"] == "cancelled"

        cash = order | {"id": str(uuid.uuid4()), "payment_method": "cash_on_delivery"}
        r = await buyer.post(f"/marketplace/listings/{listing_id}/orders", json=cash)
        assert r.json()["error"]["code"] == "payment_not_accepted"


async def test_paydunya_client_requests(monkeypatch: pytest.MonkeyPatch) -> None:
    """Format exact attendu par PayDunya (documentation HTTP/JSON)."""
    import json

    from app.core.config import Settings

    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        if request.url.path.endswith("/create"):
            return httpx.Response(
                200,
                json={
                    "response_code": "00",
                    "response_text": "https://app.paydunya.com/sandbox-checkout/invoice/test_X",
                    "description": "Checkout Invoice Created",
                    "token": "test_X",
                },
            )
        return httpx.Response(
            200,
            json={
                "response_code": "00",
                "response_text": "Transaction Found",
                "status": "completed",
                "invoice": {"token": "test_X", "total_amount": 2000},
                "receipt_url": "https://r.pdf",
            },
        )

    real = httpx.AsyncClient
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        lambda **kw: real(transport=httpx.MockTransport(handler), **kw),
    )
    settings = Settings(
        supabase_url="http://x",
        paydunya_master_key=MASTER,
        paydunya_private_key="test_private_k",
        paydunya_token="tok",  # noqa: S106 - jeton fictif de test
    )
    client = paydunya.PayDunyaProvider(settings)
    checkout = await client.create_checkout(
        amount=2000,
        description="Premium",
        items=[{"name": "Premium", "quantity": 1, "unit_price": 2000, "total_price": 2000}],
        custom_data={"payment_id": "p1"},
        reference="p1",
        phone="+221771234567",
        return_url="https://a/r",
        cancel_url="https://a/c",
        callback_url="https://a/ipn",
    )
    assert checkout == Checkout(
        "test_X", "https://app.paydunya.com/sandbox-checkout/invoice/test_X"
    )
    create = seen[0]
    assert str(create.url) == "https://app.paydunya.com/sandbox-api/v1/checkout-invoice/create"
    assert (
        create.headers["PAYDUNYA-MASTER-KEY"] == MASTER
        and create.headers["PAYDUNYA-TOKEN"] == "tok"
    )
    body = json.loads(create.content)
    assert body["invoice"]["total_amount"] == 2000 and body["invoice"]["customer"] == {
        "phone": "771234567"
    }
    assert body["invoice"]["items"]["item_0"]["name"] == "Premium"
    assert body["actions"]["callback_url"] == "https://a/ipn" and body["custom_data"] == {
        "payment_id": "p1"
    }

    confirmation = await client.confirm("test_X")
    assert str(seen[1].url).endswith("/sandbox-api/v1/checkout-invoice/confirm/test_X")
    assert confirmation == Confirmation("completed", 2000, "https://r.pdf")
    ok = urlencode(
        {
            "data[hash]": hashlib.sha512(MASTER.encode()).hexdigest(),
            "data[invoice][token]": "test_X",
        }
    )
    note = client.read_notification(ok.encode(), "application/x-www-form-urlencoded")
    assert note == Notification(token="test_X")  # noqa: S106
    assert (
        client.read_notification(b"data%5Bhash%5D=faux", "application/x-www-form-urlencoded")
        is None
    )


def test_parse_ipn_nested_fields() -> None:
    fields = form_fields(
        b"data%5Bhash%5D=abc&data%5Binvoice%5D%5Btoken%5D=test_1&data%5Bstatus%5D=completed&autre=1",
        "application/x-www-form-urlencoded",
    )
    assert fields == {"hash": "abc", "invoice.token": "test_1", "status": "completed", "autre": "1"}


# ---------------------------------------------------------------- PayTech

KEY, SECRET = "cle-api-paytech", "secret-api-paytech"  # noqa: S105 - valeurs fictives


def paytech_ipn(
    ref: str, token: str, price: int, event: str = "sale_complete", secret: str = SECRET
) -> bytes:
    import hmac

    signature = hmac.new(
        secret.encode(), f"{price}|{ref}|{KEY}".encode(), hashlib.sha256
    ).hexdigest()
    return urlencode(
        {
            "type_event": event,
            "ref_command": ref,
            "item_price": price,
            "token": token,
            "hmac_compute": signature,
        }
    ).encode()


@pytest.fixture(params=["prod"])
def paytech(
    request: pytest.FixtureRequest, monkeypatch: pytest.MonkeyPatch
) -> Iterator[list[httpx.Request]]:
    """Vrai client PayTech, API remplacée par une réponse conforme à la documentation."""
    from app.core.config import Settings

    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        token = f"tok{uuid.uuid4().hex[:12]}"  # unique : la base de test est partagée
        return httpx.Response(
            200,
            json={
                "success": 1,
                "token": token,
                "redirect_url": f"https://paytech.sn/payment/checkout/{token}",
            },
        )

    real = httpx.AsyncClient
    monkeypatch.setattr(
        httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(handler), **kw)
    )
    settings = Settings(
        supabase_url="http://x",
        paytech_api_key=KEY,
        paytech_api_secret=SECRET,
        paytech_env=request.param,
    )
    paydunya.use_provider(paydunya.PayTechProvider(settings))
    yield seen
    paydunya.use_provider(None)


async def test_paytech_premium_paid_by_signed_ipn(
    client: httpx.AsyncClient, anon_client: httpx.AsyncClient, paytech: list[httpx.Request]
) -> None:
    import json

    await client.post("/me/bootstrap")
    body = (await client.post("/me/subscription/checkout", json={"months": 1})).json()
    token = body["checkout_url"].rsplit("/", 1)[1]
    assert body["checkout_url"] == f"https://paytech.sn/payment/checkout/{token}"
    sent = json.loads(paytech[0].content)
    assert str(paytech[0].url) == "https://paytech.sn/api/payment/request-payment"
    assert paytech[0].headers["API_KEY"] == KEY and paytech[0].headers["API_SECRET"] == SECRET
    assert (sent["item_price"], sent["currency"], sent["env"]) == (2000, "XOF", "prod")
    assert sent["ref_command"] == body["payment_id"]
    assert sent["ipn_url"].endswith("/api/v1/payments/paytech/ipn")
    assert sent["success_url"].endswith(f"/paiement/retour?payment={body['payment_id']}")

    url = "/api/v1/payments/paytech/ipn"
    form = {"Content-Type": "application/x-www-form-urlencoded"}
    forged = paytech_ipn(body["payment_id"], token, 2000, secret="mauvais")  # noqa: S106
    assert (await anon_client.post(url, content=forged, headers=form)).status_code == 403
    assert (
        await anon_client.post("/api/v1/payments/paydunya/ipn", content=b"", headers=form)
    ).status_code == 404

    good = paytech_ipn(body["payment_id"], token, 2000)
    assert (await anon_client.post(url, content=good, headers=form)).status_code == 200
    assert (await anon_client.post(url, content=good, headers=form)).status_code == 200
    sub = (await client.get("/me/subscription")).json()
    assert (sub["plan"], sub["status"]) == ("premium", "active")

    page = await anon_client.get("/paiement/retour", params={"payment": body["payment_id"]})
    assert "Paiement reçu" in page.text


async def test_paytech_wrong_amount_and_cancel(
    client: httpx.AsyncClient, anon_client: httpx.AsyncClient, paytech: list[httpx.Request]
) -> None:
    await client.post("/me/bootstrap")
    form = {"Content-Type": "application/x-www-form-urlencoded"}
    first = (await client.post("/me/subscription/checkout", json={"months": 1})).json()
    await anon_client.post(
        "/api/v1/payments/paytech/ipn",
        content=paytech_ipn(first["payment_id"], first["checkout_url"].rsplit("/", 1)[1], 150),
        headers=form,
    )
    payment = (await client.get(f"/payments/{first['payment_id']}")).json()
    assert payment["status"] == "failed"

    second = (await client.post("/me/subscription/checkout", json={"months": 12})).json()
    await anon_client.post(
        "/api/v1/payments/paytech/ipn",
        content=paytech_ipn(
            second["payment_id"],
            second["checkout_url"].rsplit("/", 1)[1],
            20000,
            event="sale_canceled",
        ),
        headers=form,
    )
    assert (await client.get(f"/payments/{second['payment_id']}")).json()["status"] == "cancelled"
    assert (await client.get("/me/subscription")).json()["plan"] == "free"


@pytest.mark.parametrize("paytech", ["test"], indirect=True)
async def test_paytech_test_mode_accepts_small_debit(
    client: httpx.AsyncClient, anon_client: httpx.AsyncClient, paytech: list[httpx.Request]
) -> None:
    """En mode test, PayTech débite 100 à 150 F : le paiement est quand même accepté."""
    await client.post("/me/bootstrap")
    body = (await client.post("/me/subscription/checkout", json={"months": 1})).json()
    token = body["checkout_url"].rsplit("/", 1)[1]
    await anon_client.post(
        "/api/v1/payments/paytech/ipn",
        content=paytech_ipn(body["payment_id"], token, 123),
        headers={"Content-Type": "application/x-www-form-urlencoded"},
    )
    assert (await client.get("/me/subscription")).json()["plan"] == "premium"


def test_switch_turns_online_payments_off_without_removing_keys() -> None:
    """ONLINE_PAYMENTS_ENABLED=false : paiement coupé, clés gardées (paiement à la livraison)."""
    from app.core.config import Settings

    on = Settings(supabase_url="http://x", paytech_api_key=KEY, paytech_api_secret=SECRET)
    off = Settings(
        supabase_url="http://x",
        paytech_api_key=KEY,
        paytech_api_secret=SECRET,
        online_payments_enabled=False,
    )
    assert on.payments_enabled and on.paytech_enabled
    assert not off.payments_enabled and not off.paytech_enabled and not off.paydunya_enabled
    assert off.paytech_api_key == KEY
