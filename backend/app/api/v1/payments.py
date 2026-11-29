"""Paiement en ligne : configuration, état d'un paiement, notification PayDunya (IPN)."""

import uuid

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel

from app.api.deps import CurrentUser, SessionDep
from app.core.config import get_settings
from app.models import OnlinePayment
from app.services import payments
from app.services.paydunya import get_payment_provider

router = APIRouter(prefix="/payments", tags=["paiements"])


class PaymentsConfig(BaseModel):
    enabled: bool
    mode: str  # test | live


class PaymentOut(BaseModel):
    id: uuid.UUID
    kind: str
    status: str  # pending | completed | cancelled | failed
    amount: int
    checkout_url: str | None
    receipt_url: str | None


def payment_out(p: OnlinePayment) -> PaymentOut:
    return PaymentOut(
        id=p.id,
        kind=p.kind,
        status=p.status,
        amount=p.amount,
        checkout_url=p.checkout_url if p.status == "pending" else None,
        receipt_url=p.receipt_url,
    )


@router.get(
    "/config", response_model=PaymentsConfig, summary="Le paiement en ligne est-il disponible ?"
)
async def config(user: CurrentUser) -> PaymentsConfig:
    s = get_settings()
    return PaymentsConfig(enabled=s.payments_enabled, mode=s.paydunya_mode)


@router.get(
    "/{payment_id}", response_model=PaymentOut, summary="État d'un paiement (vérifié chez PayDunya)"
)
async def get_payment(payment_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> PaymentOut:
    payment = await payments.refresh(session, await payments.mine(session, user, payment_id))
    await session.commit()
    return payment_out(payment)


@router.post("/paydunya/ipn", include_in_schema=False)
async def paydunya_ipn(request: Request, session: SessionDep) -> Response:
    """Notification de PayDunya. Le contenu n'est jamais cru tel quel : le hash prouve
    l'origine, puis l'état est redemandé à PayDunya avant d'être appliqué."""
    provider = get_payment_provider()
    data = payments.parse_ipn(await request.body())
    if provider is None or not provider.verify_hash(data.get("hash", "")):
        return Response(status_code=403)
    payment = await payments.by_token(session, data.get("invoice.token", ""))
    if payment is not None:
        await payments.refresh(session, payment)
        await session.commit()
    return Response(status_code=200)
