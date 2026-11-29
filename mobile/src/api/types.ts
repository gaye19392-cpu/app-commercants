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

export type ShopOut = {
  id: string;
  name: string;
  activity_type: ActivityType;
  zone: string | null;
  city: string | null;
  phone: string | null;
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
  zone: string | null;
  city: string | null;
  phone: string | null;
  is_public: boolean;
  latitude: number | null;
  longitude: number | null;
}>;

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
