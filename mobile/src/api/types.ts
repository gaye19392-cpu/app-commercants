/** Types de l'API (voir docs/api.md). */
export type Language = "fr" | "wo" | "both";
export type UsageMode = "icons" | "voice" | "text";
export type MainDifficulty = "debts" | "profit" | "stock" | "customers" | "financing";
export type ActivityType = "food" | "clothing" | "tailoring" | "restaurant" | "phones" | "services" | "other";

export type UserOut = {
  id: string;
  phone: string | null;
  email: string | null;
  full_name: string | null;
  avatar_url: string | null;
  auth_providers: string[];
  language: Language;
  usage_mode: UsageMode;
  main_difficulty: MainDifficulty | null;
  consent_version: string | null;
  consent_at: string | null;
  consent_required: boolean;
};

/** Place de l'utilisateur dans la boutique : patron, gérant ou vendeur. */
export type ShopRole = "owner" | "manager" | "seller";
export type MemberRole = Exclude<ShopRole, "owner">;

export type ShopOut = {
  id: string;
  name: string;
  /** Absent des anciennes réponses : « owner ». */
  role?: ShopRole;
  activity_type: ActivityType;
  zone: string | null;
  city: string | null;
  phone: string | null;
  address?: string | null;
  email?: string | null;
  ninea?: string | null;
  rccm?: string | null;
  logo?: string | null;
  /** Plafond de crédit des employés (F) ; absent des anciennes réponses. */
  credit_limit?: number | null;
  credit_limit_block?: boolean;
  /** Carte de fidélité ; absente des anciennes réponses. */
  loyalty_every?: number | null;
  loyalty_reward?: number | null;
  loyalty_min_amount?: number;
  /** Commandes en ligne ; absent des anciennes réponses. */
  accepts_orders?: boolean;
  employees_count: number;
  is_public: boolean;
  slug: string | null;
  currency: string;
  version: number;
  latitude: number | null;
  longitude: number | null;
  public_url: string | null;
  created_at: string;
  updated_at: string;
};

export type MemberOut = { user_id: string; name: string; role: MemberRole; phone: string | null; joined_at: string };
export type InviteOut = { id: string; code: string; name: string; role: MemberRole; expires_at: string };
export type MembersOut = { members: MemberOut[]; invites: InviteOut[]; max_members: number };

export type BootstrapOut = { user: UserOut; shops: ShopOut[]; created: boolean; consent_version: string };

export type ShopCreate = {
  id: string;
  name: string;
  activity_type: ActivityType;
  zone?: string | null;
  city?: string | null;
  phone?: string | null;
};

export type ShopUpdate = Partial<{
  name: string;
  activity_type: ActivityType;
  zone: string | null;
  city: string | null;
  phone: string | null;
  address: string | null;
  email: string | null;
  ninea: string | null;
  rccm: string | null;
  logo: string | null;
  credit_limit: number | null;
  credit_limit_block: boolean;
  loyalty_every: number | null;
  loyalty_reward: number | null;
  loyalty_min_amount: number;
  is_public: boolean;
  accepts_orders: boolean;
  latitude: number | null;
  longitude: number | null;
}>;

export type ShopOrderStatus = "new" | "ready" | "done" | "cancelled";
export type ShopOrderItem = { product_id: string; name: string; qty: number; unit_price: number; original_price: number | null };
/** Commande d'un client depuis la page publique (prix figés par le serveur). */
export type ShopOrder = {
  id: string;
  number: number;
  customer_name: string;
  customer_phone: string;
  delivery: boolean;
  address: string | null;
  note: string | null;
  items: ShopOrderItem[];
  total: number;
  status: ShopOrderStatus;
  sale_id: string | null;
  created_at: string;
  done_at: string | null;
};

export type DirectoryEntry = {
  name: string;
  activity: ActivityType;
  activity_label: string;
  place: string | null;
  distance_km: number;
  url: string;
  whatsapp_url: string | null;
};

export type TrustFactor = { key: string; label: string; points: number; max_points: number; detail: string; tip: string };
export type TrustScore = {
  id: string;
  score: number;
  level: string;
  factors: TrustFactor[];
  computed_at: string;
  shared_with_consent: boolean;
  verify_url: string | null;
  disclaimer: string;
};

export type SubscriptionOut = {
  plan: "free" | "premium";
  status: "none" | "trialing" | "active" | "expired";
  current_period_end: string | null;
  trial_available: boolean;
  trial_days: number;
  premium_features: string[];
  prices: { month: number; year: number };
  support_whatsapp: string | null;
};
export type AccountDeleted = { deleted: boolean; auth_deleted: boolean };

export type MarketCategory = "fashion" | "home" | "electronics" | "food" | "beauty" | "other";
export type MarketCondition = "new" | "like_new" | "good" | "used";
export type ListingStatus = "draft" | "active" | "sold" | "removed";
export type ListingCard = {
  id: string;
  title: string;
  price: number;
  condition: MarketCondition;
  category: MarketCategory;
  city: string;
  zone: string | null;
  photo: string | null;
  status: ListingStatus;
  views: number;
  published_at: string | null;
};
export type ListingDetail = ListingCard & {
  description: string;
  delivery_fee: number;
  accepts_cash_on_delivery: boolean;
  accepts_online: boolean;
  photos: string[];
  seller: { name: string; phone_verified: boolean; member_since: string; active_listings: number };
  is_mine: boolean;
  created_at: string;
};
export type ListingInput = {
  title: string;
  category: MarketCategory;
  condition: MarketCondition;
  description: string;
  price: number;
  delivery_fee: number;
  city: string;
  zone: string | null;
  accepts_cash_on_delivery: boolean;
  accepts_online: boolean;
  photo_ids: string[];
  publish: boolean;
  legal_confirmed: boolean;
};
export type ListingPage = { items: ListingCard[]; next_before: string | null };
export type MySpace = {
  name: string;
  member_since: string;
  stats: { active: number; drafts: number; sold: number; unread_conversations: number; orders_to_handle: number };
  listings: ListingCard[];
};
export type Conversation = {
  id: string;
  listing: ListingCard;
  my_role: "buyer" | "seller";
  other_name: string;
  other_phone: string | null;
  my_phone_shared: boolean;
  last_message: string | null;
  last_message_at: string | null;
  unread: boolean;
  /** J'ai bloqué cette personne (je peux la débloquer). */
  blocked_by_me: boolean;
  /** Faux si l'un des deux a bloqué l'autre. */
  can_write: boolean;
};
export type UserReportReason = "scam" | "harassment" | "inappropriate" | "other";
export type ChatMessage = { id: string; mine: boolean; body: string; created_at: string };
export type Thread = { conversation: Conversation; messages: ChatMessage[] };
export type OrderStatus = "unpaid" | "pending" | "confirmed" | "completed" | "cancelled";
export type MarketOrder = {
  id: string;
  listing: ListingCard;
  my_role: "buyer" | "seller";
  other_name: string;
  price: number;
  delivery_fee: number;
  total: number;
  payment_method: "cash_on_delivery" | "online";
  delivery_address: string;
  buyer_phone: string;
  status: OrderStatus;
  created_at: string;
  paid_online: boolean;
  payment_id: string | null;
  /** Page de paiement (PayTech) à ouvrir tant que la commande n'est pas payée. */
  checkout_url: string | null;
};
export type OnlinePayment = {
  id: string;
  kind: "order" | "subscription";
  status: "pending" | "completed" | "cancelled" | "failed";
  amount: number;
  checkout_url: string | null;
  receipt_url: string | null;
};
export type OrderInput = { id: string; payment_method: "cash_on_delivery" | "online"; delivery_address: string; phone: string };

export type GroupOrder = {
  id: string;
  product_label: string;
  target_price: number;
  target_qty: number;
  deadline: string;
  joined_qty: number;
  participants: number;
  status: "open" | "reached" | "closed" | "cancelled";
  my_qty: number;
  is_organizer: boolean;
  organizer_name: string;
  organizer_place: string | null;
  organizer_whatsapp: string | null;
};
export type GroupOrderCreate = { id: string; product_label: string; target_price: number; target_qty: number; deadline: string; my_qty: number };

export type SyncChange = {
  table: string;
  op: "upsert" | "delete";
  id: string;
  base_version?: number;
  fields?: string[];
  data: Record<string, unknown>;
};

export type PushIn = { batch_id: string; shop_id: string; device_id: string; changes: SyncChange[] };
export type PushOut = {
  batch_id: string;
  accepted: string[];
  rejected: { table: string; id: string; code: string; message: string }[];
  conflicts: { table: string; id: string; fields: string[]; server_version: number }[];
  replayed: boolean;
};
export type PulledRow = { table: string; id: string; server_seq: number; deleted: boolean; data: Record<string, unknown> };
export type PullOut = { changes: PulledRow[]; next_cursor: number; has_more: boolean; server_time: string };
