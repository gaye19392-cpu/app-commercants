"""Mon abonnement : formule en cours, essai gratuit."""

import uuid

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.api.deps import CurrentUser, SessionDep
from app.core.config import get_settings
from app.core.rate_limit import rate_limit_user
from app.schemas.subscriptions import Prices, SubscriptionOut
from app.services import payments, subscriptions
from app.services.subscriptions import Plan

router = APIRouter(
    prefix="/me/subscription",
    tags=["abonnement"],
    dependencies=[Depends(rate_limit_user(get_settings().rate_limit_default, "default"))],
)


def _out(plan: Plan) -> SubscriptionOut:
    s = get_settings()
    return SubscriptionOut(
        plan=plan.plan,
        status=plan.status,
        current_period_end=plan.current_period_end,
        trial_available=plan.trial_available,
        trial_days=s.trial_days,
        premium_features=list(subscriptions.PREMIUM_FEATURES),
        prices=Prices(month=s.premium_price_month, year=s.premium_price_year),
        support_whatsapp=s.support_whatsapp,
    )


@router.get("", response_model=SubscriptionOut, summary="Ma formule")
async def get_subscription(user: CurrentUser, session: SessionDep) -> SubscriptionOut:
    return _out(await subscriptions.plan_of(session, user.id))


@router.post("/trial", response_model=SubscriptionOut, summary="Commencer l'essai gratuit")
async def start_trial(user: CurrentUser, session: SessionDep) -> SubscriptionOut:
    plan = await subscriptions.start_trial(session, user)
    await session.commit()
    return _out(plan)


class CheckoutIn(BaseModel):
    months: int = Field(description="1 (mois) ou 12 (an)")


class CheckoutOut(BaseModel):
    payment_id: uuid.UUID
    checkout_url: str
    amount: int


@router.post(
    "/checkout", response_model=CheckoutOut, summary="Payer le premium en ligne (PayDunya)"
)
async def checkout(data: CheckoutIn, user: CurrentUser, session: SessionDep) -> CheckoutOut:
    payment = await payments.start_subscription(session, user, data.months)
    await session.commit()
    assert payment.checkout_url is not None
    return CheckoutOut(
        payment_id=payment.id, checkout_url=payment.checkout_url, amount=payment.amount
    )
