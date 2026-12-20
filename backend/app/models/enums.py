"""Valeurs autorisées (stockées en texte + contrainte CHECK, identiques dans SQLite)."""

from enum import StrEnum

from sqlalchemy import CheckConstraint


class Language(StrEnum):
    FR = "fr"
    WO = "wo"
    BOTH = "both"


class UsageMode(StrEnum):
    ICONS = "icons"  # mode par défaut : gros boutons et images
    VOICE = "voice"
    TEXT = "text"


class MainDifficulty(StrEnum):
    DEBTS = "debts"
    PROFIT = "profit"
    STOCK = "stock"
    CUSTOMERS = "customers"
    FINANCING = "financing"


class AuthProvider(StrEnum):
    GOOGLE = "google"
    APPLE = "apple"
    PHONE = "phone"


class ActivityType(StrEnum):
    FOOD = "food"
    CLOTHING = "clothing"
    TAILORING = "tailoring"
    RESTAURANT = "restaurant"
    PHONES = "phones"
    SERVICES = "services"
    OTHER = "other"


class MemberRole(StrEnum):
    """Rôle d'un employé dans une boutique (le propriétaire n'est pas un membre : owner_id)."""

    MANAGER = "manager"  # gérant : tout le commerce, sauf les employés et l'abonnement
    SELLER = "seller"  # vendeur : ventes, crédits, encaissements, caisse ; ni coûts ni annulations


class PaymentMethod(StrEnum):
    CASH = "cash"
    WAVE = "wave"
    ORANGE_MONEY = "orange_money"
    CREDIT = "credit"  # vente à crédit : crée une dette
    MIXED = "mixed"  # plusieurs moyens : détail dans sale_payments (+ dette pour la part à crédit)


class Wallet(StrEnum):
    BUSINESS = "business"  # argent du commerce
    PERSONAL = "personal"  # argent de la maison


class ExpenseCategory(StrEnum):
    GOODS = "goods"  # marchandise
    TRANSPORT = "transport"
    RENT = "rent"
    ELECTRICITY = "electricity"
    SALARY = "salary"
    FOOD = "food"
    SCHOOL = "school"
    OTHER = "other"


class DebtStatus(StrEnum):
    OPEN = "open"  # en cours
    PARTIAL = "partial"
    PAID = "paid"
    LATE = "late"  # en retard


class StockMovementKind(StrEnum):
    RESTOCK = "restock"  # réassort (arrivage)
    LOSS = "loss"  # perte : motif obligatoire
    COUNT = "count"  # inventaire : stock compté à la main
    ADJUST = "adjust"  # correction depuis la fiche produit


class PriceChangeSource(StrEnum):
    EDIT = "edit"  # fiche produit, sans arrivage
    RESTOCK = "restock"  # fiche produit, avec un arrivage (souvent chez un fournisseur)
    IMPORT = "import"  # import Excel


class LossReason(StrEnum):
    BROKEN = "broken"  # cassé, abîmé
    EXPIRED = "expired"  # périmé, pourri
    STOLEN = "stolen"  # volé, disparu
    OWN_USE = "own_use"  # pris pour la maison
    GIFT = "gift"  # offert
    OTHER = "other"


class ReminderChannel(StrEnum):
    SMS = "sms"
    WHATSAPP = "whatsapp"


class ReminderStatus(StrEnum):
    PENDING = "pending"
    SENT = "sent"
    FAILED = "failed"
    SKIPPED_NO_CONSENT = "skipped_no_consent"


class Frequency(StrEnum):
    DAILY = "daily"
    WEEKLY = "weekly"
    MONTHLY = "monthly"


class SubscriptionPlan(StrEnum):
    FREE = "free"
    PREMIUM = "premium"


def check_in(column: str, enum: type[StrEnum], name: str | None = None) -> CheckConstraint:
    values = ", ".join(f"'{v.value}'" for v in enum)
    return CheckConstraint(f"{column} IN ({values})", name=name or f"{column}_valid")
