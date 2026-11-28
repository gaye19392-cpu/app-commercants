from datetime import date
from typing import Literal

from pydantic import BaseModel, Field


class TopProduct(BaseModel):
    label: str
    qty: int
    revenue: int


class DailyPoint(BaseModel):
    date: date
    sales: int
    expenses: int = Field(description="Dépenses du commerce seulement")


class SummaryOut(BaseModel):
    period: Literal["day", "week", "month"]
    start: date = Field(description="Premier jour inclus (heure de Dakar)")
    end: date = Field(description="Dernier jour exclu")
    sales_total: int
    sales_count: int
    sales_by_method: dict[str, int]
    expenses_business: int
    expenses_personal: int = Field(description="Argent de la maison, hors bénéfice")
    profit: int = Field(description="Ventes − dépenses du commerce")
    debts_outstanding: int
    debts_late: int
    top_products: list[TopProduct]
    daily: list[DailyPoint] = Field(description="Les 7 derniers jours, aujourd'hui inclus")


class TrustFactorOut(BaseModel):
    key: str
    label: str
    points: int
    max_points: int
    detail: str
    tip: str


class TrustScoreOut(BaseModel):
    id: str
    score: int = Field(ge=0, le=100)
    level: str
    factors: list[TrustFactorOut]
    computed_at: str
    shared_with_consent: bool
    verify_url: str | None = Field(description="Lien de vérification, seulement pendant le partage")
    disclaimer: str = (
        "Ce score résume l'activité notée dans l'application. Ce n'est pas une décision de crédit."
    )


class ConsentIn(BaseModel):
    shared: bool
