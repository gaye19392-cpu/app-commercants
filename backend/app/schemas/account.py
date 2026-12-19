"""Schémas Pydantic : profil, consentement, appareils, boutiques."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

Language = Literal["fr", "wo", "both"]
UsageMode = Literal["icons", "voice", "text"]
MainDifficulty = Literal["debts", "profit", "stock", "customers", "financing"]
ActivityType = Literal["food", "clothing", "tailoring", "restaurant", "phones", "services", "other"]
ShopRole = Literal["owner", "manager", "seller"]
MemberRoleIn = Literal["manager", "seller"]

PHONE_PATTERN = r"^\+[0-9]{8,15}$"


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    phone: str | None
    email: str | None
    full_name: str | None
    avatar_url: str | None
    auth_providers: list[str]
    language: Language
    usage_mode: UsageMode
    main_difficulty: MainDifficulty | None
    consent_version: str | None
    consent_at: datetime | None
    consent_required: bool = Field(
        default=False, description="Vrai si l'utilisateur doit (ré)accepter la confidentialité"
    )


class UserUpdate(StrictModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=120)
    language: Language | None = None
    usage_mode: UsageMode | None = None
    main_difficulty: MainDifficulty | None = None


class ConsentIn(StrictModel):
    version: str = Field(min_length=1, max_length=16)
    accepted: Literal[True]


class DeviceIn(StrictModel):
    id: str = Field(min_length=8, max_length=64, pattern=r"^[A-Za-z0-9._-]+$")
    platform: Literal["android", "ios"]
    app_version: str | None = Field(default=None, max_length=16)
    push_token: str | None = Field(default=None, max_length=512)


class DeviceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    platform: str
    app_version: str | None
    last_seen_at: datetime | None


class ShopBase(StrictModel):
    zone: str | None = Field(default=None, max_length=80)
    city: str | None = Field(default=None, max_length=80)
    phone: str | None = Field(default=None, pattern=PHONE_PATTERN)
    employees_count: int | None = Field(default=None, ge=0, le=500)
    is_public: bool | None = None
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    address: str | None = Field(default=None, max_length=160)
    email: str | None = Field(
        default=None, max_length=120, pattern=r"^$|^[^@\s]+@[^@\s]+\.[^@\s]+$"
    )
    ninea: str | None = Field(default=None, max_length=20)
    rccm: str | None = Field(default=None, max_length=40)
    logo: str | None = Field(
        default=None,
        max_length=80_000,
        pattern=r"^$|^data:image/(jpeg|png);base64,[A-Za-z0-9+/=]+$",
        description="Logo réduit en data URI (JPEG ou PNG, ≈ 60 Ko au plus)",
    )
    credit_limit: int | None = Field(
        default=None,
        ge=1,
        le=1_000_000_000,
        description="Plafond de crédit des employés en F (vide = pas de plafond)",
    )
    credit_limit_block: bool | None = Field(
        default=None, description="Bloquer les crédits au-dessus du plafond (sinon : prévenir)"
    )
    loyalty_every: int | None = Field(
        default=None,
        ge=2,
        le=100,
        description="Carte de fidélité : nombre d'achats (vide = pas de carte)",
    )
    loyalty_reward: int | None = Field(
        default=None, ge=1, le=10_000_000, description="Récompense en F après ces achats"
    )
    loyalty_min_amount: int | None = Field(
        default=None, ge=0, le=10_000_000, description="Achat minimum (F) pour gagner un tampon"
    )
    accepts_orders: bool | None = Field(
        default=None, description="Les clients commandent depuis la page de la boutique"
    )

    @model_validator(mode="after")
    def loyalty_pair(self) -> "ShopBase":
        fields = self.model_fields_set
        if ("loyalty_every" in fields) != ("loyalty_reward" in fields) or (
            (self.loyalty_every is None) != (self.loyalty_reward is None)
        ):
            raise ValueError("loyalty_every et loyalty_reward vont ensemble")
        return self

    @field_validator("zone", "city", "address", "email", "ninea", "rccm", "logo")
    @classmethod
    def empty_to_none(cls, v: str | None) -> str | None:
        return v or None


class ShopCreate(ShopBase):
    id: uuid.UUID = Field(description="UUID généré par le téléphone (création hors ligne)")
    name: str = Field(min_length=1, max_length=80)
    activity_type: ActivityType


class ShopUpdate(ShopBase):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    activity_type: ActivityType | None = None


class ShopOut(BaseModel):
    id: uuid.UUID
    name: str
    activity_type: ActivityType
    zone: str | None
    city: str | None
    phone: str | None
    address: str | None = None
    email: str | None = None
    ninea: str | None = None
    rccm: str | None = None
    logo: str | None = None
    credit_limit: int | None = None
    credit_limit_block: bool = False
    loyalty_every: int | None = None
    loyalty_reward: int | None = None
    loyalty_min_amount: int = 0
    accepts_orders: bool = False
    employees_count: int
    is_public: bool
    slug: str | None
    currency: str
    version: int
    latitude: float | None = Field(description="Position approximative (≈ 500 m)")
    longitude: float | None
    public_url: str | None = Field(
        default=None, description="Lien de la boutique en ligne si elle est publique"
    )
    created_at: datetime
    updated_at: datetime
    role: ShopRole = Field(
        default="owner", description="Mon rôle : propriétaire, gérant ou vendeur"
    )


class BootstrapOut(BaseModel):
    user: UserOut
    shops: list[ShopOut]
    created: bool = Field(description="Vrai si le profil vient d'être créé (première connexion)")
    consent_version: str = Field(
        description="Version en vigueur de la politique de confidentialité"
    )


class MemberOut(BaseModel):
    user_id: uuid.UUID
    name: str
    role: MemberRoleIn
    phone: str | None
    joined_at: datetime


class InviteIn(BaseModel):
    name: str = Field(min_length=1, max_length=80, description="Prénom de l'employé")
    role: MemberRoleIn

    @field_validator("name")
    @classmethod
    def _strip(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Nom vide")
        return v


class InviteOut(BaseModel):
    id: uuid.UUID
    code: str
    name: str
    role: MemberRoleIn
    expires_at: datetime


class MembersOut(BaseModel):
    members: list[MemberOut]
    invites: list[InviteOut]
    max_members: int


class MemberUpdate(BaseModel):
    role: MemberRoleIn


class JoinIn(BaseModel):
    code: str = Field(min_length=4, max_length=12)
