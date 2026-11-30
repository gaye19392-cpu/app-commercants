"""Marketplace (module 12)."""

import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Category = Literal["fashion", "home", "electronics", "food", "beauty", "other"]
Condition = Literal["new", "like_new", "good", "used"]
ListingStatus = Literal["draft", "active", "sold", "removed"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class ListingIn(Strict):
    title: str = Field(min_length=3, max_length=80)
    category: Category
    condition: Condition
    description: str = Field(default="", max_length=1000)
    price: int = Field(gt=0, le=100_000_000)
    delivery_fee: int = Field(default=0, ge=0, le=100_000)
    city: str = Field(min_length=2, max_length=60)
    zone: str | None = Field(default=None, max_length=80)
    accepts_cash_on_delivery: bool = True
    accepts_online: bool = False
    photo_ids: list[uuid.UUID] = Field(default_factory=list, max_length=5)
    publish: bool = False
    # Obligatoire pour publier : « Je vends un produit légal et autorisé ».
    legal_confirmed: bool = False


class StatusIn(Strict):
    status: Literal["active", "sold", "removed"]


class SellerOut(BaseModel):
    name: str
    phone_verified: bool
    member_since: date
    active_listings: int


class ListingCard(BaseModel):
    id: uuid.UUID
    title: str
    price: int
    condition: Condition
    category: Category
    city: str
    zone: str | None
    photo: str | None
    status: ListingStatus
    views: int
    published_at: datetime | None


class ListingOut(ListingCard):
    description: str
    delivery_fee: int
    accepts_cash_on_delivery: bool
    accepts_online: bool
    photos: list[str]
    seller: SellerOut
    is_mine: bool
    created_at: datetime


class ListingPage(BaseModel):
    items: list[ListingCard]
    next_before: datetime | None


class PhotoOut(BaseModel):
    id: uuid.UUID
    url: str


class MyStats(BaseModel):
    active: int
    drafts: int
    sold: int
    unread_conversations: int
    orders_to_handle: int


class MySpaceOut(BaseModel):
    name: str
    member_since: date
    stats: MyStats
    listings: list[ListingCard]


class ConversationOut(BaseModel):
    id: uuid.UUID
    listing: ListingCard
    my_role: Literal["buyer", "seller"]
    other_name: str
    other_phone: str | None  # seulement si l'autre l'a partagé
    my_phone_shared: bool
    last_message: str | None
    last_message_at: datetime | None
    unread: bool
    # Blocage : par moi (je peux débloquer) ou par l'autre (je ne peux plus écrire).
    blocked_by_me: bool = False
    can_write: bool = True


class MessageIn(Strict):
    id: uuid.UUID
    body: str = Field(min_length=1, max_length=1000)


class MessageOut(BaseModel):
    id: uuid.UUID
    mine: bool
    body: str
    created_at: datetime


class ThreadOut(BaseModel):
    conversation: ConversationOut
    messages: list[MessageOut]


class OrderIn(Strict):
    id: uuid.UUID
    payment_method: Literal["cash_on_delivery", "online"]
    delivery_address: str = Field(min_length=5, max_length=200)
    phone: str = Field(pattern=r"^\+?[0-9 ]{8,20}$")


class OrderStatusIn(Strict):
    status: Literal["confirmed", "completed", "cancelled"]


class OrderOut(BaseModel):
    id: uuid.UUID
    listing: ListingCard
    my_role: Literal["buyer", "seller"]
    other_name: str
    price: int
    delivery_fee: int
    total: int
    payment_method: str
    delivery_address: str
    buyer_phone: str
    status: str
    created_at: datetime
    paid_online: bool = False
    payment_id: uuid.UUID | None = None
    # Page de paiement à ouvrir tant que la commande en ligne n'est pas payée.
    checkout_url: str | None = None


class OrdersOut(BaseModel):
    bought: list[OrderOut]
    sold: list[OrderOut]


class ReportIn(Strict):
    reason: Literal["scam", "forbidden", "wrong_info", "other"]


class UserReportIn(Strict):
    reason: Literal["scam", "harassment", "inappropriate", "other"]
    # Signaler bloque aussi la personne, sauf si l'utilisateur décoche la case.
    block: bool = True
