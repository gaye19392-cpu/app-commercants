"""Abonnement."""

from datetime import datetime

from pydantic import BaseModel


class Prices(BaseModel):
    month: int
    year: int


class SubscriptionOut(BaseModel):
    plan: str  # free | premium
    status: str  # none | trialing | active | expired
    current_period_end: datetime | None
    trial_available: bool
    trial_days: int
    premium_features: list[str]
    prices: Prices
    support_whatsapp: str | None
