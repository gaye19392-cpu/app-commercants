"""Schémas de la synchronisation hors ligne (POST /sync/push, GET /sync/pull)."""

import uuid
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

SyncedTable = Literal[
    "products",
    "customers",
    "sales",
    "sale_items",
    "sale_payments",
    "expenses",
    "debts",
    "payments",
    "cash_closings",
    "stock_movements",
    "product_lots",
    "price_changes",
    "suppliers",
    "supplier_purchases",
    "reminders",
    "receipts",
    "invoices",
    "campaigns",
    "tontines",
    "tontine_members",
    "contributions",
    "goals",
]


class Change(BaseModel):
    model_config = ConfigDict(extra="forbid")

    table: SyncedTable
    op: Literal["upsert", "delete"]
    id: uuid.UUID
    base_version: int | None = Field(
        default=None, ge=1, description="Version connue du téléphone avant la modification"
    )
    fields: list[str] | None = Field(
        default=None, description="Champs réellement modifiés (fusion champ par champ)"
    )
    data: dict[str, Any] = Field(default_factory=dict)


class PushIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    batch_id: uuid.UUID = Field(description="Identifiant du lot, réutilisé tel quel après coupure")
    shop_id: uuid.UUID
    device_id: str = Field(min_length=8, max_length=64, pattern=r"^[A-Za-z0-9._-]+$")
    changes: list[Change] = Field(min_length=1)


class Rejected(BaseModel):
    table: str
    id: uuid.UUID
    code: str
    message: str


class Conflict(BaseModel):
    table: str
    id: uuid.UUID
    fields: list[str]
    server_version: int


class PushOut(BaseModel):
    batch_id: uuid.UUID
    accepted: list[uuid.UUID]
    rejected: list[Rejected]
    conflicts: list[Conflict]
    replayed: bool = Field(description="Vrai si ce lot avait déjà été reçu (renvoi après coupure)")


class PulledRow(BaseModel):
    table: str
    id: uuid.UUID
    server_seq: int
    deleted: bool
    data: dict[str, Any]


class PullOut(BaseModel):
    changes: list[PulledRow]
    next_cursor: int
    has_more: bool
    server_time: datetime
