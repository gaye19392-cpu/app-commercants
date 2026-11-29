"""Import de tous les modèles : Alembic les découvre via Base.metadata."""

from app.db.base import Base
from app.models.account import AuditLog, Device, Notification, Shop, Subscription, SyncBatch, User
from app.models.commerce import (
    Customer,
    Debt,
    Expense,
    Payment,
    Product,
    Receipt,
    Reminder,
    Sale,
    SaleItem,
)
from app.models.community import (
    Badge,
    Contribution,
    Goal,
    GroupOrder,
    GroupOrderParticipant,
    ShopBadge,
    Tontine,
    TontineMember,
    Training,
    TrainingProgress,
    TrustScore,
)
from app.models.marketplace import (
    Conversation,
    Listing,
    ListingPhoto,
    ListingReport,
    Message,
    Order,
)
from app.models.payments import OnlinePayment

# Tables synchronisées avec le téléphone (ordre = ordre d'application des changements,
# parents avant enfants pour respecter les clés étrangères).
SYNCED_MODELS = [
    Product,
    Customer,
    Sale,
    SaleItem,
    Expense,
    Debt,
    Payment,
    Reminder,
    Receipt,
    Tontine,
    TontineMember,
    Contribution,
    Goal,
]

__all__ = [
    "OnlinePayment",
    "Order",
    "Message",
    "ListingReport",
    "ListingPhoto",
    "Listing",
    "Conversation",
    "SYNCED_MODELS",
    "AuditLog",
    "Badge",
    "Base",
    "Contribution",
    "Customer",
    "Debt",
    "Device",
    "Expense",
    "Goal",
    "GroupOrder",
    "GroupOrderParticipant",
    "Notification",
    "Payment",
    "Product",
    "Receipt",
    "Reminder",
    "Sale",
    "SaleItem",
    "Shop",
    "ShopBadge",
    "Subscription",
    "SyncBatch",
    "Tontine",
    "TontineMember",
    "Training",
    "TrainingProgress",
    "TrustScore",
    "User",
]
