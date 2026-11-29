"""Phase 4 : dettes en retard, rappels SMS (consentement obligatoire), WhatsApp."""

import uuid
from datetime import UTC, date, datetime, timedelta
from typing import Any

import httpx
import pytest

from app.services import reminders
from app.services.sms import LogSmsProvider, SmsError, TwilioSmsProvider
from tests.helpers import change, onboard, push, row

NOW = datetime.now(UTC)
TODAY = NOW.date()


class RecordingSms:
    def __init__(self, fail: bool = False) -> None:
        self.sent: list[tuple[str, str]] = []
        self.fail = fail

    async def send(self, to: str, body: str) -> str:
        if self.fail:
            raise SmsError("panne")
        self.sent.append((to, body))
        return f"ref-{len(self.sent)}"


@pytest.fixture
async def session(app: Any) -> Any:
    from app.db.session import get_sessionmaker

    async with get_sessionmaker()() as s:
        yield s


async def premium_shop(client: httpx.AsyncClient) -> uuid.UUID:
    """Les rappels SMS font partie du premium : boutique en période d'essai."""
    shop = await onboard(client)
    assert (await client.post("/me/subscription/trial")).status_code == 200
    return shop


async def _debt(
    client: httpx.AsyncClient,
    shop: uuid.UUID,
    *,
    consent: bool,
    due: date,
    phone: str | None = "+221771234567",
    amount: int = 15000,
) -> tuple[uuid.UUID, uuid.UUID]:
    customer, debt = uuid.uuid4(), uuid.uuid4()
    await push(
        client,
        shop,
        [
            change("customers", customer, name="Awa Ndiaye", phone=phone, sms_consent=consent),
            change(
                "debts", debt, customer_id=str(customer), amount_initial=amount, due_date=str(due)
            ),
        ],
    )
    return customer, debt


async def test_overdue_debts_become_late_every_night(
    client: httpx.AsyncClient, session: Any
) -> None:
    shop = await premium_shop(client)
    _, overdue = await _debt(client, shop, consent=False, due=TODAY + timedelta(days=1))
    _, later = await _debt(client, shop, consent=False, due=TODAY + timedelta(days=30))
    assert (await row(client, shop, "debts", overdue))["status"] == "open"
    # Deux jours plus tard, le worker passe la nuit.
    assert await reminders.refresh_late_debts(session, TODAY + timedelta(days=2)) >= 1
    data = await row(client, shop, "debts", overdue)  # le téléphone reçoit le changement au pull
    assert data["status"] == "late"
    assert (await row(client, shop, "debts", later))["status"] == "open"


async def test_auto_reminder_only_with_consent_and_not_too_often(
    client: httpx.AsyncClient, session: Any
) -> None:
    shop = await premium_shop(client)
    yesterday = TODAY - timedelta(days=1)
    _, with_consent = await _debt(client, shop, consent=True, due=yesterday)
    _, without = await _debt(client, shop, consent=False, due=yesterday)
    _, no_phone = await _debt(client, shop, consent=True, due=yesterday, phone=None)

    await reminders.schedule_auto_reminders(session, NOW, interval_days=3)
    sms = RecordingSms()
    await reminders.send_pending_sms(session, sms, NOW)

    assert len([b for _, b in sms.sent if "15 000 F" in b and "Boutique Moussa" in b]) == 1
    assert sms.sent[0][0] == "+221771234567"
    debt = await row(client, shop, "debts", with_consent)
    assert debt["last_reminder_at"] is not None
    rems = [
        r for r in await _reminders(client, shop) if r["debt_id"] in {str(without), str(no_phone)}
    ]
    assert rems == []  # aucun rappel créé sans consentement ni numéro

    # Le lendemain : pas de nouveau rappel (au plus un tous les 3 jours).
    await reminders.schedule_auto_reminders(session, NOW + timedelta(days=1), interval_days=3)
    await reminders.send_pending_sms(session, sms, NOW + timedelta(days=1))
    assert len(sms.sent) == 1
    # 4 jours plus tard : nouveau rappel.
    await reminders.schedule_auto_reminders(session, NOW + timedelta(days=4), interval_days=3)
    await reminders.send_pending_sms(session, sms, NOW + timedelta(days=4))
    assert len(sms.sent) == 2


async def _reminders(client: httpx.AsyncClient, shop: uuid.UUID) -> list[dict[str, Any]]:
    from tests.helpers import pull_all

    return [r["data"] for r in await pull_all(client, shop) if r["table"] == "reminders"]


async def test_sms_requested_offline_is_sent_when_synced(
    client: httpx.AsyncClient, session: Any
) -> None:
    shop = await premium_shop(client)
    _, debt = await _debt(client, shop, consent=True, due=TODAY + timedelta(days=10))
    reminder = uuid.uuid4()
    # Le téléphone essaie de dire « envoyé » : le serveur l'ignore et l'enverra lui-même.
    await push(
        client,
        shop,
        [change("reminders", reminder, debt_id=str(debt), channel="sms", status="sent")],
    )
    assert (await row(client, shop, "reminders", reminder))["status"] == "pending"
    sms = RecordingSms()
    assert await reminders.send_pending_sms(session, sms, NOW) == {
        "sent": 1,
        "failed": 0,
        "skipped": 0,
    }
    data = await row(client, shop, "reminders", reminder)
    assert (data["status"], data["provider_ref"]) == ("sent", "ref-1")
    # Le téléphone ne peut pas réécrire l'état d'un rappel.
    await push(client, shop, [change("reminders", reminder, status="pending", fields=["status"])])
    assert (await row(client, shop, "reminders", reminder))["status"] == "sent"


async def test_sms_without_consent_is_never_sent(client: httpx.AsyncClient, session: Any) -> None:
    shop = await premium_shop(client)
    _, debt = await _debt(client, shop, consent=False, due=TODAY)
    reminder = uuid.uuid4()
    await push(client, shop, [change("reminders", reminder, debt_id=str(debt), channel="sms")])
    sms = RecordingSms()
    await reminders.send_pending_sms(session, sms, NOW)
    assert sms.sent == []
    assert (await row(client, shop, "reminders", reminder))["status"] == "skipped_no_consent"


async def test_failed_sms_is_marked_failed(client: httpx.AsyncClient, session: Any) -> None:
    shop = await premium_shop(client)
    _, debt = await _debt(client, shop, consent=True, due=TODAY)
    reminder = uuid.uuid4()
    await push(client, shop, [change("reminders", reminder, debt_id=str(debt), channel="sms")])
    await reminders.send_pending_sms(session, RecordingSms(fail=True), NOW)
    assert (await row(client, shop, "reminders", reminder))["status"] == "failed"


async def test_whatsapp_reminder_is_logged_as_sent(client: httpx.AsyncClient) -> None:
    shop = await premium_shop(client)
    _, debt = await _debt(client, shop, consent=False, due=TODAY)
    reminder = uuid.uuid4()
    await push(client, shop, [change("reminders", reminder, debt_id=str(debt), channel="whatsapp")])
    data = await row(client, shop, "reminders", reminder)
    assert data["status"] == "sent" and data["sent_at"] is not None
    assert (await row(client, shop, "debts", debt))["last_reminder_at"] is not None


def test_reminder_text() -> None:
    assert reminders.reminder_text("Awa", "Boutique Moussa", 15000) == (
        "Bonjour Awa, c'est Boutique Moussa. Petit rappel : il reste 15 000 F à payer. "
        "Merci et bonne journée !"
    )


async def test_log_provider_never_sends() -> None:
    assert (await LogSmsProvider().send("+221771234567", "test")).startswith("log-")


async def test_twilio_provider_calls_the_api() -> None:
    seen: dict[str, Any] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"], seen["body"] = str(request.url), request.content.decode()
        return httpx.Response(201, json={"sid": "SM123"})

    provider = TwilioSmsProvider("AC1", "tok", "MG1", transport=httpx.MockTransport(handler))
    assert await provider.send("+221771234567", "Bonjour") == "SM123"
    assert seen["url"].endswith("/Accounts/AC1/Messages.json")
    assert "MessagingServiceSid=MG1" in seen["body"] and "To=%2B221771234567" in seen["body"]

    failing = TwilioSmsProvider(
        "AC1", "tok", "MG1", transport=httpx.MockTransport(lambda r: httpx.Response(400))
    )
    with pytest.raises(SmsError):
        await failing.send("+221771234567", "Bonjour")
