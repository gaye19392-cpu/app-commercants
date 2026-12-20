"""Modules 1 à 4 : ventes, dépenses, dettes, stock, reçus (MVP).

Règle financière : les ventes, lignes de vente, dépenses et paiements sont IMMUABLES.
Une correction (ex. « Annuler » juste après une vente) crée une écriture d'annulation
dont `reverses_id` pointe vers l'écriture annulée. Les rapports ignorent la paire.
Montants en FCFA, entiers (BigInteger), jamais de décimales.
"""

import uuid
from datetime import date, datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, SyncMixin
from app.models.enums import (
    DebtStatus,
    ExpenseCategory,
    LossReason,
    PaymentMethod,
    PriceChangeSource,
    ReminderChannel,
    ReminderStatus,
    StockMovementKind,
    Wallet,
    check_in,
)


class Product(SyncMixin, Base):
    __tablename__ = "products"
    __table_args__ = (
        CheckConstraint("buy_price >= 0 AND sell_price >= 0", name="prices_positive"),
        CheckConstraint("low_stock_threshold >= 0", name="threshold_positive"),
        # Prix de gros : un prix et une quantité minimum, les deux ou aucun.
        CheckConstraint(
            "(wholesale_price IS NULL) = (wholesale_min_qty IS NULL)", name="wholesale_pair"
        ),
        CheckConstraint(
            "wholesale_price IS NULL OR (wholesale_price >= 0 AND wholesale_min_qty >= 2)",
            name="wholesale_valid",
        ),
        CheckConstraint("barcode <> ''", name="barcode_not_empty"),
        # Promotion : un prix promo, avec ou sans date de fin.
        CheckConstraint("promo_price IS NULL OR promo_price >= 0", name="promo_valid"),
        CheckConstraint("promo_until IS NULL OR promo_price IS NOT NULL", name="promo_until_price"),
        Index("ix_products_shop_seq", "shop_id", "server_seq"),
        # Recherche au scan. Pas d'unicité : deux téléphones hors ligne pourraient donner le
        # même code à deux produits ; l'application prévient au lieu de refuser la synchro.
        Index("ix_products_shop_barcode", "shop_id", "barcode"),
    )

    name: Mapped[str] = mapped_column(String(80), nullable=False)
    category: Mapped[str | None] = mapped_column(String(40))
    buy_price: Mapped[int] = mapped_column(BigInteger, nullable=False, server_default=text("0"))
    sell_price: Mapped[int] = mapped_column(BigInteger, nullable=False)
    # Le stock peut devenir négatif si une vente hors ligne dépasse le stock connu :
    # on l'affiche, on ne bloque jamais la vente.
    stock_qty: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    low_stock_threshold: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )
    unit: Mapped[str | None] = mapped_column(String(16))  # kg, L, pièce…
    # Prix unitaire appliqué dès wholesale_min_qty unités dans une vente (revendeurs).
    wholesale_price: Mapped[int | None] = mapped_column(BigInteger)
    wholesale_min_qty: Mapped[int | None] = mapped_column(Integer)
    # Promotion : prix appliqué jusqu'au promo_until inclus (heure de Dakar), ou sans fin.
    promo_price: Mapped[int | None] = mapped_column(BigInteger)
    promo_until: Mapped[date | None] = mapped_column(Date)
    # Code-barres imprimé sur l'emballage (EAN-13, EAN-8, Code 128…) ou QR code.
    barcode: Mapped[str | None] = mapped_column(String(32))
    photo_url: Mapped[str | None] = mapped_column(Text)  # chemin dans Supabase Storage
    # Fournisseur habituel : regroupe la liste de réassort et l'envoie au bon numéro.
    supplier_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("suppliers.id", ondelete="SET NULL")
    )


class Customer(SyncMixin, Base):
    __tablename__ = "customers"
    __table_args__ = (Index("ix_customers_shop_seq", "shop_id", "server_seq"),)

    name: Mapped[str] = mapped_column(String(80), nullable=False)
    phone: Mapped[str | None] = mapped_column(String(16))
    # Consentement du client aux rappels SMS (loi sénégalaise sur les données personnelles).
    sms_consent: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("false"))
    sms_consent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Accord séparé pour les promotions et nouveautés (prospection : accord préalable exigé).
    promo_consent: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    promo_consent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    notes: Mapped[str | None] = mapped_column(Text)
    # Plafond de crédit de ce client (F CFA) : au-delà, le téléphone prévient avant une
    # vente à crédit. Réglé par le patron ou le gérant, jamais par un vendeur.
    credit_limit: Mapped[int | None] = mapped_column(BigInteger)


class Supplier(SyncMixin, Base):
    """Fournisseur : grossiste, marché, importateur… chez qui le commerçant achète."""

    __tablename__ = "suppliers"
    __table_args__ = (Index("ix_suppliers_shop_seq", "shop_id", "server_seq"),)

    name: Mapped[str] = mapped_column(String(80), nullable=False)
    phone: Mapped[str | None] = mapped_column(String(16))
    notes: Mapped[str | None] = mapped_column(Text)


class SupplierPurchase(SyncMixin, Base):
    """Achat chez un fournisseur (marchandise reçue). Ce que le commerçant lui doit :
    total des achats − paiements (dépenses « marchandise » liées au fournisseur).

    Immuable : annuler crée une écriture d'annulation (reverses_id). Un achat ne change
    pas le bénéfice ; c'est le paiement (une dépense) qui sort de la caisse.
    """

    __tablename__ = "supplier_purchases"
    __table_args__ = (
        CheckConstraint("amount > 0", name="amount_positive"),
        Index("ix_supplier_purchases_shop_seq", "shop_id", "server_seq"),
        Index("ix_supplier_purchases_supplier", "supplier_id", "purchased_at"),
    )

    supplier_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("suppliers.id", ondelete="RESTRICT"), nullable=False
    )
    amount: Mapped[int] = mapped_column(BigInteger, nullable=False)
    purchased_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    note: Mapped[str | None] = mapped_column(String(200))
    reverses_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("supplier_purchases.id", ondelete="RESTRICT"), unique=True
    )


class Sale(SyncMixin, Base):
    __tablename__ = "sales"
    __table_args__ = (
        check_in("payment_method", PaymentMethod),
        CheckConstraint("total >= 0", name="total_positive"),
        CheckConstraint("discount >= 0", name="discount_positive"),
        Index("ix_sales_shop_seq", "shop_id", "server_seq"),
        Index("ix_sales_shop_sold_at", "shop_id", "sold_at"),
    )

    customer_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("customers.id", ondelete="SET NULL")
    )
    total: Mapped[int] = mapped_column(BigInteger, nullable=False)
    # Remise accordée sur la vente (F) : total = articles − remise. Les ventes au montant
    # libre n'en ont pas (le commerçant tape directement le prix).
    discount: Mapped[int] = mapped_column(BigInteger, nullable=False, server_default=text("0"))
    # La remise est (ou contient) la récompense de la carte de fidélité du client : le
    # vendeur peut l'accorder, dans la limite de la récompense prévue par le patron.
    loyalty_reward: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    payment_method: Mapped[str] = mapped_column(String(16), nullable=False)
    sold_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    note: Mapped[str | None] = mapped_column(String(200))
    reverses_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("sales.id", ondelete="RESTRICT"), unique=True
    )
    # Qui a vendu : rempli par le serveur avec le compte connecté (jamais par le téléphone).
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL")
    )


class SaleItem(SyncMixin, Base):
    __tablename__ = "sale_items"
    __table_args__ = (
        CheckConstraint("qty > 0 AND unit_price >= 0", name="qty_price_positive"),
        CheckConstraint(
            "original_price IS NULL OR original_price >= 0", name="original_price_positive"
        ),
        Index("ix_sale_items_shop_seq", "shop_id", "server_seq"),
    )

    sale_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("sales.id", ondelete="CASCADE"), nullable=False, index=True
    )
    product_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("products.id", ondelete="SET NULL")
    )
    label: Mapped[str] = mapped_column(String(80), nullable=False)  # nom figé au moment de la vente
    qty: Mapped[int] = mapped_column(Integer, nullable=False)
    unit_price: Mapped[int] = mapped_column(BigInteger, nullable=False)
    unit_cost: Mapped[int] = mapped_column(BigInteger, nullable=False, server_default=text("0"))
    # Prix normal quand une promotion a baissé unit_price (affiché barré sur le reçu).
    original_price: Mapped[int | None] = mapped_column(BigInteger)


class SalePayment(SyncMixin, Base):
    """Part payée d'une vente en plusieurs moyens (ex. 50 000 en espèces + 30 000 par Wave).

    Seulement pour les ventes « mixed ». La part à crédit n'est pas ici : c'est une dette
    liée à la vente. Immuable comme la vente : annuler la vente annule ses parts.
    """

    __tablename__ = "sale_payments"
    __table_args__ = (
        CheckConstraint("amount > 0", name="amount_positive"),
        CheckConstraint("method IN ('cash', 'wave', 'orange_money')", name="method_valid"),
        Index("ix_sale_payments_shop_seq", "shop_id", "server_seq"),
    )

    sale_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("sales.id", ondelete="CASCADE"), nullable=False, index=True
    )
    method: Mapped[str] = mapped_column(String(16), nullable=False)
    amount: Mapped[int] = mapped_column(BigInteger, nullable=False)


class CashClosing(SyncMixin, Base):
    """Clôture de caisse : le soir, le commerçant compte l'argent liquide de la caisse.

    L'application calcule ce qui devrait s'y trouver (fond de caisse + entrées − sorties en
    espèces depuis la clôture précédente) ; la ligne garde ces chiffres tels qu'ils étaient
    au moment du comptage. Immuable : recompter crée une nouvelle clôture qui remplace
    l'ancienne (replaces_id).
    """

    __tablename__ = "cash_closings"
    __table_args__ = (
        CheckConstraint(
            "opening_cash >= 0 AND cash_in >= 0 AND cash_out >= 0 AND counted_cash >= 0",
            name="amounts_positive",
        ),
        CheckConstraint("withdrawn >= 0 AND withdrawn <= counted_cash", name="withdrawn_valid"),
        CheckConstraint("expected_cash = opening_cash + cash_in - cash_out", name="expected_valid"),
        CheckConstraint("period_start <= closed_at", name="period_valid"),
        Index("ix_cash_closings_shop_seq", "shop_id", "server_seq"),
        Index("ix_cash_closings_shop_closed_at", "shop_id", "closed_at"),
    )

    period_start: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    closed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    opening_cash: Mapped[int] = mapped_column(BigInteger, nullable=False)
    cash_in: Mapped[int] = mapped_column(BigInteger, nullable=False)
    cash_out: Mapped[int] = mapped_column(BigInteger, nullable=False)
    expected_cash: Mapped[int] = mapped_column(BigInteger, nullable=False)
    counted_cash: Mapped[int] = mapped_column(BigInteger, nullable=False)
    # Argent sorti de la caisse après le comptage (mis de côté, banque) ; le reste est le
    # fond de caisse du lendemain.
    withdrawn: Mapped[int] = mapped_column(BigInteger, nullable=False, server_default=text("0"))
    note: Mapped[str | None] = mapped_column(String(200))
    replaces_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("cash_closings.id", ondelete="RESTRICT"), unique=True
    )


class StockMovement(SyncMixin, Base):
    """Mouvement de stock d'un produit : réassort, perte (avec motif), inventaire, correction.

    Le serveur ajoute qty_delta au stock du produit à la réception (comme une ligne de vente
    le retire) : deux téléphones peuvent compter ou vendre en même temps sans s'écraser.
    unit_cost est le prix d'achat au moment du mouvement (valeur des pertes). Immuable.
    """

    __tablename__ = "stock_movements"
    __table_args__ = (
        check_in("kind", StockMovementKind),
        check_in("reason", LossReason),
        CheckConstraint("(kind = 'loss') = (reason IS NOT NULL)", name="reason_only_for_loss"),
        CheckConstraint("qty_delta <> 0 OR kind = 'count'", name="qty_delta_not_zero"),
        CheckConstraint("kind <> 'loss' OR qty_delta < 0", name="loss_negative"),
        CheckConstraint("kind <> 'restock' OR qty_delta > 0", name="restock_positive"),
        CheckConstraint("unit_cost >= 0", name="unit_cost_positive"),
        Index("ix_stock_movements_shop_seq", "shop_id", "server_seq"),
        Index("ix_stock_movements_shop_moved_at", "shop_id", "moved_at"),
        Index("ix_stock_movements_product", "product_id", "moved_at"),
    )

    product_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("products.id", ondelete="CASCADE"), nullable=False
    )
    kind: Mapped[str] = mapped_column(String(8), nullable=False)
    reason: Mapped[str | None] = mapped_column(String(8))
    qty_delta: Mapped[int] = mapped_column(Integer, nullable=False)
    # Stock connu du téléphone avant le mouvement (inventaire : « attendu »).
    qty_before: Mapped[int | None] = mapped_column(Integer)
    unit_cost: Mapped[int] = mapped_column(BigInteger, nullable=False, server_default=text("0"))
    moved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    note: Mapped[str | None] = mapped_column(String(200))


class ProductLot(SyncMixin, Base):
    """Lot d'un produit avec sa date de péremption (lait, yaourt, conserves…).

    Le téléphone ne tient pas de stock par lot : il attribue le stock restant du produit aux
    lots dont la date est la plus lointaine (on vend d'abord ce qui périme en premier) et
    prévient 7 jours avant la date. Un lot retiré (vendu, jeté) est supprimé (deleted_at).
    Patron et gérant écrivent ; le vendeur voit les dates.
    """

    __tablename__ = "product_lots"
    __table_args__ = (
        CheckConstraint("qty > 0 AND qty <= 1000000", name="qty_range"),
        Index("ix_product_lots_shop_seq", "shop_id", "server_seq"),
        Index("ix_product_lots_product", "product_id", "expires_on"),
    )

    product_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("products.id", ondelete="CASCADE"), nullable=False
    )
    # Quantité reçue dans ce lot.
    qty: Mapped[int] = mapped_column(Integer, nullable=False)
    expires_on: Mapped[date] = mapped_column(Date, nullable=False)


class PriceChange(SyncMixin, Base):
    """Changement du prix d'achat ou de vente d'un produit (historique des prix).

    Le téléphone l'écrit quand on modifie la fiche produit (avec ou sans arrivage) ou qu'on
    importe un fichier Excel. Il sert à voir l'évolution des prix chez le fournisseur et à
    prévenir quand la marge baisse. Immuable ; patron et gérant seulement (prix d'achat).
    """

    __tablename__ = "price_changes"
    __table_args__ = (
        check_in("source", PriceChangeSource),
        CheckConstraint(
            "old_buy >= 0 AND new_buy >= 0 AND old_sell >= 0 AND new_sell >= 0",
            name="prices_positive",
        ),
        CheckConstraint("old_buy <> new_buy OR old_sell <> new_sell", name="something_changed"),
        Index("ix_price_changes_shop_seq", "shop_id", "server_seq"),
        Index("ix_price_changes_product", "product_id", "changed_at"),
    )

    product_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("products.id", ondelete="CASCADE"), nullable=False
    )
    old_buy: Mapped[int] = mapped_column(BigInteger, nullable=False)
    new_buy: Mapped[int] = mapped_column(BigInteger, nullable=False)
    old_sell: Mapped[int] = mapped_column(BigInteger, nullable=False)
    new_sell: Mapped[int] = mapped_column(BigInteger, nullable=False)
    source: Mapped[str] = mapped_column(String(8), nullable=False)
    # Fournisseur de l'arrivage, s'il y en a un.
    supplier_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("suppliers.id", ondelete="SET NULL")
    )
    changed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)


class Expense(SyncMixin, Base):
    __tablename__ = "expenses"
    __table_args__ = (
        check_in("wallet", Wallet),
        check_in("category", ExpenseCategory),
        CheckConstraint("method IN ('cash', 'wave', 'orange_money')", name="method_valid"),
        CheckConstraint("amount > 0", name="amount_positive"),
        # Paiement à un fournisseur : toujours un achat de marchandise du commerce.
        CheckConstraint(
            "supplier_id IS NULL OR (category = 'goods' AND wallet = 'business')",
            name="supplier_goods",
        ),
        Index("ix_expenses_shop_seq", "shop_id", "server_seq"),
        Index("ix_expenses_supplier", "supplier_id"),
        Index("ix_expenses_shop_spent_at", "shop_id", "spent_at"),
    )

    amount: Mapped[int] = mapped_column(BigInteger, nullable=False)
    category: Mapped[str] = mapped_column(String(16), nullable=False)
    wallet: Mapped[str] = mapped_column(String(8), nullable=False, server_default="business")
    # Caisse d'où sort l'argent (journal de caisse). NULL pour les dépenses d'avant : espèces.
    method: Mapped[str | None] = mapped_column(String(16))
    spent_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    note: Mapped[str | None] = mapped_column(String(200))
    reverses_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("expenses.id", ondelete="RESTRICT"), unique=True
    )
    # Paiement d'un fournisseur (diminue ce qu'on lui doit).
    supplier_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("suppliers.id", ondelete="RESTRICT")
    )


class Debt(SyncMixin, Base):
    """Dette d'un client. amount_remaining et status sont recalculés à partir des paiements."""

    __tablename__ = "debts"
    __table_args__ = (
        check_in("status", DebtStatus),
        CheckConstraint(
            "amount_initial > 0 AND amount_remaining >= 0 AND amount_remaining <= amount_initial",
            name="amounts_coherent",
        ),
        Index("ix_debts_shop_seq", "shop_id", "server_seq"),
        Index("ix_debts_shop_status_due", "shop_id", "status", "due_date"),
    )

    customer_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("customers.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    sale_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("sales.id", ondelete="SET NULL")
    )
    amount_initial: Mapped[int] = mapped_column(BigInteger, nullable=False)
    amount_remaining: Mapped[int] = mapped_column(BigInteger, nullable=False)
    due_date: Mapped[date | None] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(8), nullable=False, server_default="open")
    last_reminder_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Payment(SyncMixin, Base):
    __tablename__ = "payments"
    __table_args__ = (
        CheckConstraint("amount > 0", name="amount_positive"),
        CheckConstraint("method IN ('cash', 'wave', 'orange_money')", name="method_valid"),
        Index("ix_payments_shop_seq", "shop_id", "server_seq"),
    )

    debt_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("debts.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    amount: Mapped[int] = mapped_column(BigInteger, nullable=False)
    method: Mapped[str] = mapped_column(String(16), nullable=False)
    paid_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    reverses_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("payments.id", ondelete="RESTRICT"), unique=True
    )


class Reminder(SyncMixin, Base):
    """Rappel de dette. Les SMS sont envoyés par le serveur (worker ARQ) à la synchronisation."""

    __tablename__ = "reminders"
    __table_args__ = (
        check_in("channel", ReminderChannel),
        check_in("status", ReminderStatus),
        Index("ix_reminders_shop_seq", "shop_id", "server_seq"),
        Index("ix_reminders_status", "status"),
    )

    debt_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("debts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    channel: Mapped[str] = mapped_column(String(8), nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False, server_default="pending")
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    provider_ref: Mapped[str | None] = mapped_column(String(128))


class Receipt(SyncMixin, Base):
    __tablename__ = "receipts"
    __table_args__ = (
        Index("ix_receipts_shop_seq", "shop_id", "server_seq"),
        # Numéro attribué hors ligne par le téléphone : non unique (deux appareils possibles).
        Index("ix_receipts_shop_number", "shop_id", "number"),
    )

    sale_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("sales.id", ondelete="CASCADE"), nullable=False, index=True
    )
    number: Mapped[str] = mapped_column(String(24), nullable=False)  # ex. 0048 (par boutique)
    pdf_path: Mapped[str | None] = mapped_column(Text)  # chemin Supabase Storage (bucket privé)


class Invoice(SyncMixin, Base):
    """Devis ou facture préparé sur le téléphone (PDF imprimé hors ligne).

    Quand le client accepte, le téléphone enregistre la vente (payée ou à crédit) et garde
    le lien sale_id. Modifiable tant qu'il est « open » ; le patron et le gérant seulement.
    """

    __tablename__ = "invoices"
    __table_args__ = (
        CheckConstraint("kind IN ('quote', 'invoice')", name="kind_valid"),
        CheckConstraint("status IN ('open', 'done', 'cancelled')", name="status_valid"),
        CheckConstraint("total >= 0 AND discount >= 0", name="amounts_positive"),
        CheckConstraint("due_on IS NULL OR due_on >= issued_on", name="due_after_issue"),
        CheckConstraint("length(items) <= 20000", name="items_size"),
        Index("ix_invoices_shop_seq", "shop_id", "server_seq"),
        # Numéro attribué hors ligne par le téléphone : non unique (deux appareils possibles).
        Index("ix_invoices_shop_number", "shop_id", "kind", "number"),
    )

    kind: Mapped[str] = mapped_column(String(8), nullable=False)
    number: Mapped[str] = mapped_column(String(24), nullable=False)  # ex. D-2026-0003
    customer_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("customers.id", ondelete="SET NULL")
    )
    customer_name: Mapped[str] = mapped_column(String(80), nullable=False)
    customer_phone: Mapped[str | None] = mapped_column(String(16))
    # Lignes en JSON : [{"productId", "label", "qty", "unitPrice"}] (lu par le téléphone).
    items: Mapped[str] = mapped_column(Text, nullable=False)
    discount: Mapped[int] = mapped_column(BigInteger, nullable=False, server_default=text("0"))
    total: Mapped[int] = mapped_column(BigInteger, nullable=False)
    issued_on: Mapped[date] = mapped_column(Date, nullable=False)
    # Devis : valable jusqu'au ; facture : à payer avant le.
    due_on: Mapped[date | None] = mapped_column(Date)
    note: Mapped[str | None] = mapped_column(String(300))
    status: Mapped[str] = mapped_column(String(10), nullable=False, server_default=text("'open'"))
    sale_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("sales.id", ondelete="SET NULL")
    )


class Campaign(SyncMixin, Base):
    """Message groupé (promo, nouveauté…) envoyé aux clients qui ont accepté.

    Le téléphone ouvre WhatsApp ou l'application SMS client par client (pas d'envoi caché,
    pas de groupe : chaque client reçoit son message seul) et note qui l'a reçu. Le patron
    et le gérant seulement.
    """

    __tablename__ = "campaigns"
    __table_args__ = (
        CheckConstraint(
            "template IN ('promo', 'new', 'restock', 'holiday', 'free')", name="template_valid"
        ),
        CheckConstraint("channel IN ('whatsapp', 'sms')", name="channel_valid"),
        CheckConstraint("length(message) BETWEEN 1 AND 1000", name="message_size"),
        CheckConstraint("length(recipients) <= 60000", name="recipients_size"),
        CheckConstraint("length(sent) <= 30000", name="sent_size"),
        Index("ix_campaigns_shop_seq", "shop_id", "server_seq"),
    )

    template: Mapped[str] = mapped_column(String(10), nullable=False)
    channel: Mapped[str] = mapped_column(String(10), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    # « Bonjour <prénom> » ajouté devant le message, client par client.
    greeting: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    product_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("products.id", ondelete="SET NULL")
    )
    # Destinataires en JSON : [{"id", "name", "phone"}] ; sent : ids des clients déjà servis.
    recipients: Mapped[str] = mapped_column(Text, nullable=False)
    sent: Mapped[str] = mapped_column(Text, nullable=False, server_default=text("'[]'"))
