/**
 * Schéma SQLite local (expo-sqlite + Drizzle). Miroir des tables synchronisées du serveur.
 *
 * Règles :
 * - Toutes les écritures se font d'abord ici, puis partent au serveur via la table `outbox`.
 * - Identifiants : UUID v4 générés sur le téléphone.
 * - Dates : texte ISO 8601 en UTC (ex. 2026-11-28T08:31:54.503Z), triable comme du texte.
 *   L'affichage se fait en heure de Dakar (Africa/Dakar = UTC+0, sans heure d'été).
 * - Montants : entiers en FCFA, jamais de décimales.
 * - Ventes, lignes de vente, dépenses, paiements : jamais modifiés. « Annuler » crée une
 *   écriture dont reverses_id pointe vers l'écriture annulée.
 */
import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const now = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;

/** Colonnes communes à toutes les tables synchronisées. */
const syncColumns = {
  id: text("id").primaryKey(),
  shopId: text("shop_id").notNull(),
  createdAt: text("created_at").notNull().default(now),
  updatedAt: text("updated_at").notNull().default(now),
  deletedAt: text("deleted_at"),
  version: integer("version").notNull().default(1),
  deviceId: text("device_id"),
  /** Position dans le flux du serveur ; NULL tant que la ligne n'est pas synchronisée. */
  serverSeq: integer("server_seq"),
};

// ---------------------------------------------------------------- Compte et boutique

/** Profil local de l'utilisateur connecté (une seule ligne). */
export const profile = sqliteTable("profile", {
  id: text("id").primaryKey(),
  authUserId: text("auth_user_id").notNull(),
  phone: text("phone"),
  email: text("email"),
  fullName: text("full_name"),
  avatarUrl: text("avatar_url"),
  authProviders: text("auth_providers", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
  language: text("language", { enum: ["fr", "wo", "both"] }).notNull().default("fr"),
  usageMode: text("usage_mode", { enum: ["icons", "voice", "text"] }).notNull().default("icons"),
  mainDifficulty: text("main_difficulty", {
    enum: ["debts", "profit", "stock", "customers", "financing"],
  }),
  consentVersion: text("consent_version"),
  consentAt: text("consent_at"),
});

export const shops = sqliteTable("shops", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id").notNull(),
  name: text("name").notNull(),
  activityType: text("activity_type", {
    enum: ["food", "clothing", "tailoring", "restaurant", "phones", "services", "other"],
  }).notNull(),
  zone: text("zone"),
  city: text("city"),
  phone: text("phone"),
  // Profil affiché en en-tête des reçus et des rapports (adresse, identifiants, logo).
  address: text("address"),
  email: text("email"),
  ninea: text("ninea"),
  rccm: text("rccm"),
  /** Logo réduit en data URI (JPEG ≈ 256 px). */
  logo: text("logo"),
  /** Plafond de crédit des employés (F) : au-dessus, le patron est prévenu, ou le crédit bloqué. */
  creditLimit: integer("credit_limit"),
  creditLimitBlock: integer("credit_limit_block", { mode: "boolean" }).notNull().default(false),
  /** Carte de fidélité : après loyaltyEvery achats (≥ loyaltyMinAmount F), loyaltyReward F de remise. */
  loyaltyEvery: integer("loyalty_every"),
  loyaltyReward: integer("loyalty_reward"),
  loyaltyMinAmount: integer("loyalty_min_amount").notNull().default(0),
  isPublic: integer("is_public", { mode: "boolean" }).notNull().default(false),
  /** Commandes en ligne : les clients commandent depuis la page publique. */
  acceptsOrders: integer("accepts_orders", { mode: "boolean" }).notNull().default(false),
  slug: text("slug"),
  currency: text("currency").notNull().default("XOF"),
  version: integer("version").notNull().default(1),
  updatedAt: text("updated_at").notNull().default(now),
  /** Place de l'utilisateur : patron (« owner »), gérant ou vendeur d'une boutique où il travaille. */
  role: text("role", { enum: ["owner", "manager", "seller"] }).notNull().default("owner"),
  /** Faux tant que la boutique créée hors ligne n'a pas été envoyée au serveur (POST /shops). */
  serverSynced: integer("server_synced", { mode: "boolean" }).notNull().default(false),
});

// ---------------------------------------------------------------- Modules 1 à 4 (MVP)

export const products = sqliteTable(
  "products",
  {
    ...syncColumns,
    name: text("name").notNull(),
    category: text("category"),
    buyPrice: integer("buy_price").notNull().default(0),
    sellPrice: integer("sell_price").notNull(),
    stockQty: integer("stock_qty").notNull().default(0),
    lowStockThreshold: integer("low_stock_threshold").notNull().default(0),
    unit: text("unit"),
    /** Prix unitaire appliqué dès wholesaleMinQty unités dans une vente (les deux ou aucun). */
    wholesalePrice: integer("wholesale_price"),
    wholesaleMinQty: integer("wholesale_min_qty"),
    /** Promotion : prix appliqué à la vente jusqu'au promoUntil inclus (AAAA-MM-JJ), ou sans fin. */
    promoPrice: integer("promo_price"),
    promoUntil: text("promo_until"),
    /** Code-barres de l'emballage (EAN-13 normalisé, Code 128, QR…). */
    barcode: text("barcode"),
    photoUrl: text("photo_url"),
    /** Photo prise hors ligne, pas encore envoyée au Storage. */
    localPhotoUri: text("local_photo_uri"),
    /** Fournisseur habituel (liste de réassort). Toujours vide chez le vendeur. */
    supplierId: text("supplier_id"),
  },
  (t) => [index("ix_products_shop").on(t.shopId, t.deletedAt), index("ix_products_barcode").on(t.shopId, t.barcode)],
);

export const customers = sqliteTable(
  "customers",
  {
    ...syncColumns,
    name: text("name").notNull(),
    phone: text("phone"),
    smsConsent: integer("sms_consent", { mode: "boolean" }).notNull().default(false),
    smsConsentAt: text("sms_consent_at"),
    /** Accord pour recevoir promos et nouveautés (distinct des rappels de dette). */
    promoConsent: integer("promo_consent", { mode: "boolean" }).notNull().default(false),
    promoConsentAt: text("promo_consent_at"),
    notes: text("notes"),
    /** Plafond de crédit du client (F CFA, null : pas de plafond). Patron ou gérant. */
    creditLimit: integer("credit_limit"),
  },
  (t) => [index("ix_customers_shop").on(t.shopId, t.deletedAt)],
);

/** Fournisseur : grossiste, marché, importateur… chez qui le commerçant achète. */
export const suppliers = sqliteTable(
  "suppliers",
  {
    ...syncColumns,
    name: text("name").notNull(),
    phone: text("phone"),
    notes: text("notes"),
  },
  (t) => [index("ix_suppliers_shop").on(t.shopId, t.deletedAt)],
);

/**
 * Achat reçu d'un fournisseur (immuable, annuler = écriture inverse). Ce qu'on lui doit :
 * achats − paiements (dépenses « marchandise » avec supplier_id).
 */
export const supplierPurchases = sqliteTable(
  "supplier_purchases",
  {
    ...syncColumns,
    supplierId: text("supplier_id").notNull(),
    amount: integer("amount").notNull(),
    purchasedAt: text("purchased_at").notNull(),
    note: text("note"),
    reversesId: text("reverses_id"),
  },
  (t) => [
    index("ix_supplier_purchases_supplier").on(t.supplierId, t.purchasedAt),
    uniqueIndex("uq_supplier_purchases_reverses").on(t.reversesId),
  ],
);

export const sales = sqliteTable(
  "sales",
  {
    ...syncColumns,
    customerId: text("customer_id"),
    total: integer("total").notNull(),
    /** Remise sur la vente (F) : total = articles − remise. Patron et gérant seulement. */
    discount: integer("discount").notNull().default(0),
    /** La remise est la récompense de fidélité du client (le vendeur peut l'accorder). */
    loyaltyReward: integer("loyalty_reward", { mode: "boolean" }).notNull().default(false),
    paymentMethod: text("payment_method", {
      // « mixed » : plusieurs moyens, détail dans sale_payments (+ dette pour la part à crédit).
      enum: ["cash", "wave", "orange_money", "credit", "mixed"],
    }).notNull(),
    soldAt: text("sold_at").notNull(),
    note: text("note"),
    reversesId: text("reverses_id"),
    /** Compte qui a fait la vente (rempli par le serveur) : ventes par employé. */
    createdBy: text("created_by"),
  },
  (t) => [
    index("ix_sales_shop_sold_at").on(t.shopId, t.soldAt),
    uniqueIndex("uq_sales_reverses").on(t.reversesId),
  ],
);

export const saleItems = sqliteTable(
  "sale_items",
  {
    ...syncColumns,
    saleId: text("sale_id").notNull(),
    productId: text("product_id"),
    label: text("label").notNull(),
    qty: integer("qty").notNull(),
    unitPrice: integer("unit_price").notNull(),
    unitCost: integer("unit_cost").notNull().default(0),
    /** Prix normal quand une promotion a baissé unitPrice (barré sur le reçu). */
    originalPrice: integer("original_price"),
  },
  (t) => [index("ix_sale_items_sale").on(t.saleId)],
);

/** Part payée d'une vente en plusieurs moyens (la part à crédit est une dette). Immuable. */
export const salePayments = sqliteTable(
  "sale_payments",
  {
    ...syncColumns,
    saleId: text("sale_id").notNull(),
    method: text("method", { enum: ["cash", "wave", "orange_money"] }).notNull(),
    amount: integer("amount").notNull(),
  },
  (t) => [index("ix_sale_payments_sale").on(t.saleId)],
);

export const expenses = sqliteTable(
  "expenses",
  {
    ...syncColumns,
    amount: integer("amount").notNull(),
    category: text("category", {
      enum: ["goods", "transport", "rent", "electricity", "salary", "food", "school", "other"],
    }).notNull(),
    wallet: text("wallet", { enum: ["business", "personal"] }).notNull().default("business"),
    /** Caisse d'où sort l'argent ; NULL (anciennes dépenses) = espèces. */
    method: text("method", { enum: ["cash", "wave", "orange_money"] }),
    spentAt: text("spent_at").notNull(),
    note: text("note"),
    reversesId: text("reverses_id"),
    /** Paiement d'un fournisseur (diminue ce qu'on lui doit). */
    supplierId: text("supplier_id"),
  },
  (t) => [
    index("ix_expenses_shop_spent_at").on(t.shopId, t.spentAt),
    uniqueIndex("uq_expenses_reverses").on(t.reversesId),
    index("ix_expenses_supplier").on(t.supplierId),
  ],
);

/** Clôture de caisse : comptage de l'argent liquide le soir (immuable, recompter = remplacer). */
export const cashClosings = sqliteTable(
  "cash_closings",
  {
    ...syncColumns,
    periodStart: text("period_start").notNull(),
    closedAt: text("closed_at").notNull(),
    openingCash: integer("opening_cash").notNull(),
    cashIn: integer("cash_in").notNull(),
    cashOut: integer("cash_out").notNull(),
    expectedCash: integer("expected_cash").notNull(),
    countedCash: integer("counted_cash").notNull(),
    withdrawn: integer("withdrawn").notNull().default(0),
    note: text("note"),
    replacesId: text("replaces_id"),
  },
  (t) => [
    index("ix_cash_closings_shop_closed_at").on(t.shopId, t.closedAt),
    uniqueIndex("uq_cash_closings_replaces").on(t.replacesId),
  ],
);

/**
 * Mouvement de stock avec son motif : réassort, perte (cassé, périmé, volé…), inventaire,
 * correction. Le serveur ajoute qty_delta au stock du produit. Immuable.
 */
export const stockMovements = sqliteTable(
  "stock_movements",
  {
    ...syncColumns,
    productId: text("product_id").notNull(),
    kind: text("kind", { enum: ["restock", "loss", "count", "adjust"] }).notNull(),
    reason: text("reason", { enum: ["broken", "expired", "stolen", "own_use", "gift", "other"] }),
    qtyDelta: integer("qty_delta").notNull(),
    qtyBefore: integer("qty_before"),
    unitCost: integer("unit_cost").notNull().default(0),
    movedAt: text("moved_at").notNull(),
    note: text("note"),
  },
  (t) => [index("ix_stock_movements_shop_moved_at").on(t.shopId, t.movedAt), index("ix_stock_movements_product").on(t.productId, t.movedAt)],
);

/**
 * Changement du prix d'achat ou de vente d'un produit (historique des prix). Immuable ;
 * jamais reçu par le vendeur. source : fiche produit, arrivage ou import Excel.
 */
export const priceChanges = sqliteTable(
  "price_changes",
  {
    ...syncColumns,
    productId: text("product_id").notNull(),
    oldBuy: integer("old_buy").notNull(),
    newBuy: integer("new_buy").notNull(),
    oldSell: integer("old_sell").notNull(),
    newSell: integer("new_sell").notNull(),
    source: text("source", { enum: ["edit", "restock", "import"] }).notNull(),
    supplierId: text("supplier_id"),
    changedAt: text("changed_at").notNull(),
  },
  (t) => [index("ix_price_changes_product").on(t.productId, t.changedAt), index("ix_price_changes_shop").on(t.shopId, t.changedAt)],
);

/** Lot d'un produit et sa date de péremption (AAAA-MM-JJ) ; qty : quantité reçue. */
export const productLots = sqliteTable(
  "product_lots",
  {
    ...syncColumns,
    productId: text("product_id").notNull(),
    qty: integer("qty").notNull(),
    expiresOn: text("expires_on").notNull(),
  },
  (t) => [index("ix_product_lots_product").on(t.productId, t.expiresOn), index("ix_product_lots_shop").on(t.shopId, t.deletedAt)],
);

export const debts = sqliteTable(
  "debts",
  {
    ...syncColumns,
    customerId: text("customer_id").notNull(),
    saleId: text("sale_id"),
    amountInitial: integer("amount_initial").notNull(),
    amountRemaining: integer("amount_remaining").notNull(),
    dueDate: text("due_date"), // AAAA-MM-JJ
    status: text("status", { enum: ["open", "partial", "paid", "late"] }).notNull().default("open"),
    lastReminderAt: text("last_reminder_at"),
  },
  (t) => [
    index("ix_debts_customer").on(t.customerId),
    index("ix_debts_shop_status_due").on(t.shopId, t.status, t.dueDate),
  ],
);

export const payments = sqliteTable(
  "payments",
  {
    ...syncColumns,
    debtId: text("debt_id").notNull(),
    amount: integer("amount").notNull(),
    method: text("method", { enum: ["cash", "wave", "orange_money"] }).notNull(),
    paidAt: text("paid_at").notNull(),
    reversesId: text("reverses_id"),
  },
  (t) => [index("ix_payments_debt").on(t.debtId), uniqueIndex("uq_payments_reverses").on(t.reversesId)],
);

export const reminders = sqliteTable(
  "reminders",
  {
    ...syncColumns,
    debtId: text("debt_id").notNull(),
    channel: text("channel", { enum: ["sms", "whatsapp"] }).notNull(),
    status: text("status", { enum: ["pending", "sent", "failed", "skipped_no_consent"] })
      .notNull()
      .default("pending"),
    sentAt: text("sent_at"),
    providerRef: text("provider_ref"),
  },
  (t) => [index("ix_reminders_debt").on(t.debtId)],
);

export const receipts = sqliteTable(
  "receipts",
  {
    ...syncColumns,
    saleId: text("sale_id").notNull(),
    number: text("number").notNull(),
    pdfPath: text("pdf_path"),
  },
  (t) => [index("ix_receipts_sale").on(t.saleId)],
);

/**
 * Devis ou facture (PDF imprimé sur le téléphone). items : lignes en JSON
 * ([{ productId, label, qty, unitPrice }], productId vide pour une ligne libre).
 * Quand le client accepte : vente payée ou à crédit, status « done » et saleId.
 */
export const invoices = sqliteTable(
  "invoices",
  {
    ...syncColumns,
    kind: text("kind", { enum: ["quote", "invoice"] }).notNull(),
    number: text("number").notNull(),
    customerId: text("customer_id"),
    customerName: text("customer_name").notNull(),
    customerPhone: text("customer_phone"),
    items: text("items").notNull(),
    discount: integer("discount").notNull().default(0),
    total: integer("total").notNull(),
    issuedOn: text("issued_on").notNull(),
    dueOn: text("due_on"),
    note: text("note"),
    status: text("status", { enum: ["open", "done", "cancelled"] }).notNull().default("open"),
    saleId: text("sale_id"),
  },
  (t) => [index("ix_invoices_shop").on(t.shopId, t.kind, t.deletedAt)],
);

/**
 * Message groupé (promo, nouveauté…) : WhatsApp ou SMS ouvert client par client, jamais en
 * groupe ; `recipients` [{id,name,phone}] et `sent` [ids] en JSON. Patron et gérant.
 */
export const campaigns = sqliteTable(
  "campaigns",
  {
    ...syncColumns,
    template: text("template", { enum: ["promo", "new", "restock", "holiday", "free"] }).notNull(),
    channel: text("channel", { enum: ["whatsapp", "sms"] }).notNull(),
    message: text("message").notNull(),
    greeting: integer("greeting", { mode: "boolean" }).notNull().default(true),
    productId: text("product_id"),
    recipients: text("recipients").notNull(),
    sent: text("sent").notNull().default("[]"),
  },
  (t) => [index("ix_campaigns_shop").on(t.shopId, t.deletedAt)],
);

// ---------------------------------------------------------------- Modules 7 et 11 (après le MVP)

export const tontines = sqliteTable("tontines", {
  ...syncColumns,
  name: text("name").notNull(),
  contributionAmount: integer("contribution_amount").notNull(),
  frequency: text("frequency", { enum: ["daily", "weekly", "monthly"] }).notNull(),
  startDate: text("start_date").notNull(),
  status: text("status").notNull().default("active"),
});

export const tontineMembers = sqliteTable("tontine_members", {
  ...syncColumns,
  tontineId: text("tontine_id").notNull(),
  name: text("name").notNull(),
  phone: text("phone"),
  turnOrder: integer("turn_order").notNull(),
});

export const contributions = sqliteTable("contributions", {
  ...syncColumns,
  memberId: text("member_id").notNull(),
  roundNo: integer("round_no").notNull(),
  amount: integer("amount").notNull(),
  dueDate: text("due_date").notNull(),
  paidAt: text("paid_at"),
  status: text("status").notNull().default("due"),
});

export const goals = sqliteTable("goals", {
  ...syncColumns,
  type: text("type").notNull(),
  target: integer("target").notNull(),
  period: text("period", { enum: ["day", "week", "month"] }).notNull(),
  progress: integer("progress").notNull().default(0),
  note: text("note"),
});

// ---------------------------------------------------------------- Synchronisation

/**
 * File d'attente des changements locaux à envoyer (POST /sync/push).
 * Une ligne = un INSERT, UPDATE ou suppression logique sur une table synchronisée.
 */
export const outbox = sqliteTable(
  "outbox",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    tableName: text("table_name").notNull(),
    rowId: text("row_id").notNull(),
    /** Boutique du changement : chaque boutique est envoyée avec son propre shop_id. */
    shopId: text("shop_id"),
    op: text("op", { enum: ["upsert", "delete"] }).notNull(),
    /** Ligne complète au moment du changement (JSON, noms de colonnes serveur). */
    payload: text("payload", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
    /** Version de la ligne connue du téléphone avant ce changement (détection de conflit). */
    baseVersion: integer("base_version"),
    /** Champs réellement modifiés (noms serveur), pour la fusion champ par champ. */
    fields: text("fields", { mode: "json" }).$type<string[]>(),
    createdAt: text("created_at").notNull().default(now),
    /** Lot en cours d'envoi : réutilisé tel quel en cas de coupure (idempotence). */
    batchId: text("batch_id"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
  },
  (t) => [index("ix_outbox_batch").on(t.batchId), index("ix_outbox_created").on(t.createdAt), index("ix_outbox_shop").on(t.shopId)],
);

/** État de la synchronisation (clé / valeur) : curseur de pull, dernière synchro, Wi-Fi seul… */
export const syncState = sqliteTable("sync_state", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

/** Tables synchronisées, dans l'ordre d'application (parents avant enfants). */
export const SYNCED_TABLES = {
  products,
  customers,
  sales,
  sale_items: saleItems,
  sale_payments: salePayments,
  expenses,
  debts,
  payments,
  cash_closings: cashClosings,
  stock_movements: stockMovements,
  product_lots: productLots,
  price_changes: priceChanges,
  suppliers,
  supplier_purchases: supplierPurchases,
  reminders,
  receipts,
  invoices,
  campaigns,
  tontines,
  tontine_members: tontineMembers,
  contributions,
  goals,
} as const;

export type SyncedTableName = keyof typeof SYNCED_TABLES;
