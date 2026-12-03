"""Codes de connexion par SMS : hook « Send SMS » de Supabase et fournisseur Orange."""

import base64
import hashlib
import hmac
import json
import time
from typing import Any

import httpx
import pytest

from app.api.v1 import hooks
from app.core.config import Settings, get_settings
from app.services import sms
from app.services.sms import OrangeSmsProvider, SmsError, get_sms_provider

KEY = b"cle-de-test-du-hook-supabase-32o"
SECRET = "v1,whsec_" + base64.b64encode(KEY).decode()


class RecordingSms:
    def __init__(self, fail: bool = False) -> None:
        self.sent: list[tuple[str, str]] = []
        self.fail = fail

    async def send(self, to: str, body: str) -> str:
        if self.fail:
            raise SmsError("Orange SMS 403")
        self.sent.append((to, body))
        return "ref-1"


def signed(
    body: bytes, *, key: bytes = KEY, ts: int | None = None, msg_id: str = "msg_1"
) -> dict[str, str]:
    ts = int(time.time()) if ts is None else ts
    sig = base64.b64encode(
        hmac.new(key, f"{msg_id}.{ts}.".encode() + body, hashlib.sha256).digest()
    ).decode()
    return {
        "webhook-id": msg_id,
        "webhook-timestamp": str(ts),
        "webhook-signature": f"v1,{sig}",
        "content-type": "application/json",
    }


def payload(phone: str = "221771234567", otp: str = "482913") -> bytes:
    return json.dumps({"user": {"id": "u1", "phone": phone}, "sms": {"otp": otp}}).encode()


@pytest.fixture
def recorder(app: Any) -> RecordingSms:
    rec = RecordingSms()
    settings = get_settings().model_copy(update={"supabase_sms_hook_secret": SECRET})
    app.dependency_overrides[get_settings] = lambda: settings
    app.dependency_overrides[hooks.sms_provider] = lambda: rec
    return rec


URL = "/api/v1/hooks/send-sms"


async def test_hook_sends_the_code(anon_client: httpx.AsyncClient, recorder: RecordingSms) -> None:
    body = payload()
    r = await anon_client.post(URL, content=body, headers=signed(body))
    assert r.status_code == 200 and r.json() == {}
    assert recorder.sent == [
        ("+221771234567", "Votre code Mon Commerce : 482913. Ne le donnez à personne.")
    ]


@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"key": b"une-autre-cle"},
        {"ts": int(time.time()) - 3600},
    ],
    ids=["sans-signature", "mauvaise-cle", "trop-ancienne"],
)
async def test_hook_refuses_unsigned_requests(
    anon_client: httpx.AsyncClient, recorder: RecordingSms, headers: dict[str, Any]
) -> None:
    body = payload()
    h = signed(body, **headers) if headers else {"content-type": "application/json"}
    r = await anon_client.post(URL, content=body, headers=h)
    assert r.status_code == 401
    assert r.json()["error"]["http_code"] == 401
    assert recorder.sent == []


async def test_hook_refuses_a_tampered_body(
    anon_client: httpx.AsyncClient, recorder: RecordingSms
) -> None:
    h = signed(payload(otp="111111"))
    r = await anon_client.post(URL, content=payload(otp="222222"), headers=h)
    assert r.status_code == 401 and recorder.sent == []


async def test_hook_only_sends_to_senegal(
    anon_client: httpx.AsyncClient, recorder: RecordingSms
) -> None:
    body = payload(phone="447700900123")
    r = await anon_client.post(URL, content=body, headers=signed(body))
    assert r.status_code == 400 and recorder.sent == []


async def test_hook_reports_provider_failure(
    app: Any, anon_client: httpx.AsyncClient, recorder: RecordingSms
) -> None:
    app.dependency_overrides[hooks.sms_provider] = lambda: RecordingSms(fail=True)
    body = payload()
    r = await anon_client.post(URL, content=body, headers=signed(body))
    assert r.status_code == 502
    assert r.json()["error"]["http_code"] == 502


async def test_hook_disabled_without_secret(app: Any, anon_client: httpx.AsyncClient) -> None:
    settings = get_settings().model_copy(update={"supabase_sms_hook_secret": None})
    app.dependency_overrides[get_settings] = lambda: settings
    body = payload()
    r = await anon_client.post(URL, content=body, headers=signed(body))
    assert r.status_code == 503


def test_signature_accepts_any_of_several_signatures() -> None:
    body = payload()
    h = signed(body)
    h["webhook-signature"] = "v1,AAAA " + h["webhook-signature"]
    assert hooks.verify_signature(SECRET, h, body)
    assert hooks.verify_signature(SECRET.removeprefix("v1,whsec_"), h, body)


def test_otp_text_fits_in_one_sms() -> None:
    assert len(hooks.otp_text("123456")) <= 160


@pytest.fixture(autouse=True)
def _fresh_orange_tokens() -> None:
    sms._orange_tokens.clear()


async def test_orange_provider_gets_a_token_then_sends() -> None:
    calls: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        if request.url.path == "/oauth/v3/token":
            assert (
                request.headers["authorization"]
                == "Basic " + base64.b64encode(b"id:secret").decode()
            )
            assert request.content == b"grant_type=client_credentials"
            return httpx.Response(
                200, json={"access_token": "tok1", "expires_in": 3600, "token_type": "Bearer"}
            )
        assert request.headers["authorization"] == "Bearer tok1"
        return httpx.Response(
            201,
            json={
                "outboundSMSMessageRequest": {
                    "resourceURL": "https://api.orange.com/x/requests/abc123"
                }
            },
        )

    provider = OrangeSmsProvider("id", "secret", transport=httpx.MockTransport(handler))
    assert await provider.send("+221771234567", "Bonjour") == "abc123"
    assert await provider.send("+221771234567", "Encore") == "abc123"

    sends = [c for c in calls if c.url.path != "/oauth/v3/token"]
    assert len(calls) - len(sends) == 1  # un seul jeton pour deux SMS
    assert sends[0].url.raw_path == b"/smsmessaging/v1/outbound/tel%3A%2B2210000/requests"
    assert json.loads(sends[0].content) == {
        "outboundSMSMessageRequest": {
            "address": "tel:+221771234567",
            "senderAddress": "tel:+2210000",
            "outboundSMSTextMessage": {"message": "Bonjour"},
        }
    }


async def test_orange_provider_renews_an_expired_token_once() -> None:
    tokens = iter(["old", "new"])
    seen: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/oauth/v3/token":
            return httpx.Response(200, json={"access_token": next(tokens), "expires_in": 3600})
        seen.append(request.headers["authorization"])
        if request.headers["authorization"] == "Bearer old":
            return httpx.Response(401, json={"code": 42, "message": "Expired credentials"})
        return httpx.Response(201, json={"outboundSMSMessageRequest": {}})

    provider = OrangeSmsProvider(
        "id2", "s", sender_name="MonCommerce", transport=httpx.MockTransport(handler)
    )
    assert await provider.send("+221771234567", "Bonjour")
    assert seen == ["Bearer old", "Bearer new"]


async def test_orange_provider_raises_on_failure() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/oauth/v3/token":
            return httpx.Response(200, json={"access_token": "t", "expires_in": 3600})
        return httpx.Response(
            403,
            json={
                "requestError": {
                    "policyException": {
                        "messageId": "POL3003",
                        "text": "Policy error: %1",
                        "variables": ["Insufficient credit"],
                    }
                }
            },
        )

    # La raison donnée par Orange est gardée dans l'erreur (et donc dans le journal).
    with pytest.raises(SmsError, match="403 : POL3003 Policy error: Insufficient credit"):
        await OrangeSmsProvider("id3", "s", transport=httpx.MockTransport(handler)).send(
            "+221771234567", "x"
        )

    with pytest.raises(SmsError, match="OAuth"):
        await OrangeSmsProvider(
            "id4", "s", transport=httpx.MockTransport(lambda r: httpx.Response(401))
        ).send("+221771234567", "x")


def test_orange_reason_other_formats() -> None:
    from app.services.sms import _orange_reason

    plain = httpx.Response(
        403, json={"code": 42, "message": "Expired", "description": "Bundle expired"}
    )
    assert _orange_reason(plain) == " : 42 Expired Bundle expired"
    assert _orange_reason(httpx.Response(500, text="oops")) == ""
    assert _orange_reason(httpx.Response(403, json=[])) == ""


def test_get_sms_provider_orange() -> None:
    base = get_settings()
    provider = get_sms_provider(
        base.model_copy(
            update={"sms_provider": "orange", "orange_client_id": "a", "orange_client_secret": "b"}
        )
    )
    assert isinstance(provider, OrangeSmsProvider) and provider.sender == "tel:+2210000"
    with pytest.raises(RuntimeError):
        get_sms_provider(base.model_copy(update={"sms_provider": "orange"}))
    assert isinstance(base, Settings)
