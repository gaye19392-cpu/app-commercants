import uuid
from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class GroupOrderCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    id: uuid.UUID = Field(description="UUID créé par le téléphone (création idempotente)")
    product_label: str = Field(min_length=2, max_length=80, examples=["Sac de riz 50 kg"])
    target_price: int = Field(gt=0, description="Prix visé par unité (F)")
    target_qty: int = Field(gt=1, le=100_000)
    deadline: date
    my_qty: int = Field(default=0, ge=0, le=100_000)


class ParticipationIn(BaseModel):
    qty: int = Field(ge=0, le=100_000, description="0 = se retirer")


class GroupOrderOut(BaseModel):
    id: uuid.UUID
    product_label: str
    target_price: int
    target_qty: int
    deadline: date
    joined_qty: int
    participants: int
    status: Literal["open", "reached", "closed", "cancelled"]
    my_qty: int
    is_organizer: bool
    organizer_name: str
    organizer_place: str | None
    organizer_whatsapp: str | None
