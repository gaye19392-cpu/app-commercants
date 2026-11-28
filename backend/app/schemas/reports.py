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
