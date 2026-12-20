BEGIN;

CREATE TABLE alembic_version (
    version_num VARCHAR(32) NOT NULL, 
    CONSTRAINT alembic_version_pkc PRIMARY KEY (version_num)
);

-- Running upgrade  -> 0001

DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'extensions') THEN CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions; ELSE CREATE EXTENSION IF NOT EXISTS postgis; END IF; END $$;;

CREATE SEQUENCE IF NOT EXISTS sync_seq AS BIGINT;

CREATE OR REPLACE FUNCTION bump_sync_seq() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
            NEW.server_seq := nextval('sync_seq');
            NEW.updated_at := now();
            RETURN NEW;
        END;
        $$;;

CREATE OR REPLACE FUNCTION forbid_financial_update() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
            RAISE EXCEPTION USING
                MESSAGE = 'Écriture financière immuable (' || TG_TABLE_NAME
                    || ') : créer une écriture d''annulation',
                ERRCODE = 'check_violation';
        END;
        $$;;

INSERT INTO alembic_version (version_num) VALUES ('0001') RETURNING alembic_version.version_num;

-- Running upgrade 0001 -> 0002

CREATE TABLE audit_log (
    id BIGSERIAL NOT NULL, 
    user_id UUID, 
    action VARCHAR(48) NOT NULL, 
    details JSONB DEFAULT '{}' NOT NULL, 
    ip INET, 
    device_id VARCHAR(64), 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_audit_log PRIMARY KEY (id)
);

CREATE INDEX ix_audit_log_user_id ON audit_log (user_id);

CREATE TABLE badges (
    code VARCHAR(32) NOT NULL, 
    title_fr VARCHAR(80) NOT NULL, 
    title_wo VARCHAR(80), 
    rule JSONB NOT NULL, 
    CONSTRAINT pk_badges PRIMARY KEY (code)
);

CREATE TABLE trainings (
    id UUID NOT NULL, 
    title_fr VARCHAR(120) NOT NULL, 
    title_wo VARCHAR(120), 
    audio_url_fr TEXT, 
    audio_url_wo TEXT, 
    duration_s INTEGER NOT NULL, 
    category VARCHAR(24) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_trainings PRIMARY KEY (id)
);

CREATE TABLE users (
    id UUID NOT NULL, 
    auth_user_id UUID NOT NULL, 
    phone VARCHAR(16), 
    email VARCHAR(320), 
    full_name VARCHAR(120), 
    avatar_url TEXT, 
    auth_providers VARCHAR(16)[] DEFAULT '{}' NOT NULL, 
    language VARCHAR(4) DEFAULT 'fr' NOT NULL, 
    usage_mode VARCHAR(8) DEFAULT 'icons' NOT NULL, 
    main_difficulty VARCHAR(16), 
    consent_version VARCHAR(16), 
    consent_at TIMESTAMP WITH TIME ZONE, 
    deleted_at TIMESTAMP WITH TIME ZONE, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_users PRIMARY KEY (id), 
    CONSTRAINT ck_users_language_valid CHECK (language IN ('fr', 'wo', 'both')), 
    CONSTRAINT ck_users_main_difficulty_valid CHECK (main_difficulty IN ('debts', 'profit', 'stock', 'customers', 'financing')), 
    CONSTRAINT ck_users_phone_e164 CHECK (phone IS NULL OR phone ~ '^\+[0-9]{8,15}$'), 
    CONSTRAINT ck_users_usage_mode_valid CHECK (usage_mode IN ('icons', 'voice', 'text')), 
    CONSTRAINT uq_users_auth_user_id UNIQUE (auth_user_id), 
    CONSTRAINT uq_users_phone UNIQUE (phone)
);

CREATE TABLE devices (
    id VARCHAR(64) NOT NULL, 
    user_id UUID NOT NULL, 
    platform VARCHAR(8) NOT NULL, 
    app_version VARCHAR(16), 
    push_token TEXT, 
    last_seen_at TIMESTAMP WITH TIME ZONE, 
    last_pull_cursor BIGINT DEFAULT 0 NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_devices PRIMARY KEY (id), 
    CONSTRAINT fk_devices_user_id_users FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX ix_devices_user_id ON devices (user_id);

CREATE TABLE notifications (
    id UUID NOT NULL, 
    user_id UUID NOT NULL, 
    type VARCHAR(32) NOT NULL, 
    payload JSONB DEFAULT '{}' NOT NULL, 
    read_at TIMESTAMP WITH TIME ZONE, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_notifications PRIMARY KEY (id), 
    CONSTRAINT fk_notifications_user_id_users FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX ix_notifications_user_id ON notifications (user_id);

CREATE TABLE shops (
    id UUID NOT NULL, 
    owner_id UUID NOT NULL, 
    name VARCHAR(80) NOT NULL, 
    activity_type VARCHAR(16) NOT NULL, 
    zone VARCHAR(80), 
    city VARCHAR(80), 
    location geography(POINT,4326), 
    employees_count INTEGER DEFAULT 0 NOT NULL, 
    is_public BOOLEAN DEFAULT false NOT NULL, 
    slug VARCHAR(64), 
    currency VARCHAR(3) DEFAULT 'XOF' NOT NULL, 
    phone VARCHAR(16), 
    version INTEGER DEFAULT 1 NOT NULL, 
    deleted_at TIMESTAMP WITH TIME ZONE, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_shops PRIMARY KEY (id), 
    CONSTRAINT ck_shops_activity_type_valid CHECK (activity_type IN ('food', 'clothing', 'tailoring', 'restaurant', 'phones', 'services', 'other')), 
    CONSTRAINT ck_shops_employees_count_positive CHECK (employees_count >= 0), 
    CONSTRAINT fk_shops_owner_id_users FOREIGN KEY(owner_id) REFERENCES users (id) ON DELETE CASCADE, 
    CONSTRAINT uq_shops_slug UNIQUE (slug)
);

CREATE INDEX ix_shops_location ON shops USING gist (location);

CREATE INDEX ix_shops_owner_id ON shops (owner_id);

CREATE TABLE subscriptions (
    id UUID NOT NULL, 
    user_id UUID NOT NULL, 
    plan VARCHAR(8) DEFAULT 'free' NOT NULL, 
    status VARCHAR(16) NOT NULL, 
    provider VARCHAR(16), 
    provider_ref VARCHAR(128), 
    current_period_end TIMESTAMP WITH TIME ZONE, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_subscriptions PRIMARY KEY (id), 
    CONSTRAINT ck_subscriptions_plan_valid CHECK (plan IN ('free', 'premium')), 
    CONSTRAINT fk_subscriptions_user_id_users FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX ix_subscriptions_user_id ON subscriptions (user_id);

CREATE TABLE training_progress (
    id UUID NOT NULL, 
    user_id UUID NOT NULL, 
    training_id UUID NOT NULL, 
    position_s INTEGER DEFAULT 0 NOT NULL, 
    completed_at TIMESTAMP WITH TIME ZONE, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_training_progress PRIMARY KEY (id), 
    CONSTRAINT fk_training_progress_training_id_trainings FOREIGN KEY(training_id) REFERENCES trainings (id) ON DELETE CASCADE, 
    CONSTRAINT fk_training_progress_user_id_users FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
    CONSTRAINT uq_training_progress_user_id_training_id UNIQUE (user_id, training_id)
);

CREATE TABLE customers (
    name VARCHAR(80) NOT NULL, 
    phone VARCHAR(16), 
    sms_consent BOOLEAN DEFAULT false NOT NULL, 
    sms_consent_at TIMESTAMP WITH TIME ZONE, 
    notes TEXT, 
    id UUID NOT NULL, 
    deleted_at TIMESTAMP WITH TIME ZONE, 
    version INTEGER DEFAULT 1 NOT NULL, 
    device_id VARCHAR(64), 
    server_seq BIGINT DEFAULT nextval('sync_seq') NOT NULL, 
    shop_id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_customers PRIMARY KEY (id), 
    CONSTRAINT fk_customers_shop_id_shops FOREIGN KEY(shop_id) REFERENCES shops (id) ON DELETE CASCADE
);

CREATE INDEX ix_customers_shop_seq ON customers (shop_id, server_seq);

CREATE TABLE expenses (
    amount BIGINT NOT NULL, 
    category VARCHAR(16) NOT NULL, 
    wallet VARCHAR(8) DEFAULT 'business' NOT NULL, 
    spent_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    note VARCHAR(200), 
    reverses_id UUID, 
    id UUID NOT NULL, 
    deleted_at TIMESTAMP WITH TIME ZONE, 
    version INTEGER DEFAULT 1 NOT NULL, 
    device_id VARCHAR(64), 
    server_seq BIGINT DEFAULT nextval('sync_seq') NOT NULL, 
    shop_id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_expenses PRIMARY KEY (id), 
    CONSTRAINT ck_expenses_category_valid CHECK (category IN ('goods', 'transport', 'rent', 'electricity', 'salary', 'food', 'school', 'other')), 
    CONSTRAINT ck_expenses_wallet_valid CHECK (wallet IN ('business', 'personal')), 
    CONSTRAINT ck_expenses_amount_positive CHECK (amount > 0), 
    CONSTRAINT fk_expenses_reverses_id_expenses FOREIGN KEY(reverses_id) REFERENCES expenses (id) ON DELETE RESTRICT, 
    CONSTRAINT fk_expenses_shop_id_shops FOREIGN KEY(shop_id) REFERENCES shops (id) ON DELETE CASCADE, 
    CONSTRAINT uq_expenses_reverses_id UNIQUE (reverses_id)
);

CREATE INDEX ix_expenses_shop_seq ON expenses (shop_id, server_seq);

CREATE INDEX ix_expenses_shop_spent_at ON expenses (shop_id, spent_at);

CREATE TABLE goals (
    type VARCHAR(24) NOT NULL, 
    target INTEGER NOT NULL, 
    period VARCHAR(8) NOT NULL, 
    progress INTEGER DEFAULT 0 NOT NULL, 
    note TEXT, 
    id UUID NOT NULL, 
    deleted_at TIMESTAMP WITH TIME ZONE, 
    version INTEGER DEFAULT 1 NOT NULL, 
    device_id VARCHAR(64), 
    server_seq BIGINT DEFAULT nextval('sync_seq') NOT NULL, 
    shop_id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_goals PRIMARY KEY (id), 
    CONSTRAINT fk_goals_shop_id_shops FOREIGN KEY(shop_id) REFERENCES shops (id) ON DELETE CASCADE
);

CREATE INDEX ix_goals_shop_seq ON goals (shop_id, server_seq);

CREATE TABLE group_orders (
    id UUID NOT NULL, 
    organizer_shop_id UUID NOT NULL, 
    product_label VARCHAR(80) NOT NULL, 
    target_price BIGINT NOT NULL, 
    target_qty INTEGER NOT NULL, 
    deadline DATE NOT NULL, 
    status VARCHAR(12) DEFAULT 'open' NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_group_orders PRIMARY KEY (id), 
    CONSTRAINT fk_group_orders_organizer_shop_id_shops FOREIGN KEY(organizer_shop_id) REFERENCES shops (id) ON DELETE CASCADE
);

CREATE INDEX ix_group_orders_organizer_shop_id ON group_orders (organizer_shop_id);

CREATE TABLE products (
    name VARCHAR(80) NOT NULL, 
    category VARCHAR(40), 
    buy_price BIGINT DEFAULT 0 NOT NULL, 
    sell_price BIGINT NOT NULL, 
    stock_qty INTEGER DEFAULT 0 NOT NULL, 
    low_stock_threshold INTEGER DEFAULT 0 NOT NULL, 
    unit VARCHAR(16), 
    photo_url TEXT, 
    id UUID NOT NULL, 
    deleted_at TIMESTAMP WITH TIME ZONE, 
    version INTEGER DEFAULT 1 NOT NULL, 
    device_id VARCHAR(64), 
    server_seq BIGINT DEFAULT nextval('sync_seq') NOT NULL, 
    shop_id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_products PRIMARY KEY (id), 
    CONSTRAINT ck_products_prices_positive CHECK (buy_price >= 0 AND sell_price >= 0), 
    CONSTRAINT ck_products_threshold_positive CHECK (low_stock_threshold >= 0), 
    CONSTRAINT fk_products_shop_id_shops FOREIGN KEY(shop_id) REFERENCES shops (id) ON DELETE CASCADE
);

CREATE INDEX ix_products_shop_seq ON products (shop_id, server_seq);

CREATE TABLE shop_badges (
    id UUID NOT NULL, 
    shop_id UUID NOT NULL, 
    badge_code VARCHAR(32) NOT NULL, 
    earned_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_shop_badges PRIMARY KEY (id), 
    CONSTRAINT fk_shop_badges_badge_code_badges FOREIGN KEY(badge_code) REFERENCES badges (code) ON DELETE CASCADE, 
    CONSTRAINT fk_shop_badges_shop_id_shops FOREIGN KEY(shop_id) REFERENCES shops (id) ON DELETE CASCADE, 
    CONSTRAINT uq_shop_badges_shop_id_badge_code UNIQUE (shop_id, badge_code)
);

CREATE TABLE sync_batches (
    batch_id UUID NOT NULL, 
    shop_id UUID NOT NULL, 
    device_id VARCHAR(64) NOT NULL, 
    result JSONB NOT NULL, 
    received_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_sync_batches PRIMARY KEY (batch_id), 
    CONSTRAINT fk_sync_batches_shop_id_shops FOREIGN KEY(shop_id) REFERENCES shops (id) ON DELETE CASCADE
);

CREATE INDEX ix_sync_batches_shop_id ON sync_batches (shop_id);

CREATE TABLE tontines (
    name VARCHAR(80) NOT NULL, 
    contribution_amount BIGINT NOT NULL, 
    frequency VARCHAR(8) NOT NULL, 
    start_date DATE NOT NULL, 
    status VARCHAR(12) DEFAULT 'active' NOT NULL, 
    id UUID NOT NULL, 
    deleted_at TIMESTAMP WITH TIME ZONE, 
    version INTEGER DEFAULT 1 NOT NULL, 
    device_id VARCHAR(64), 
    server_seq BIGINT DEFAULT nextval('sync_seq') NOT NULL, 
    shop_id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_tontines PRIMARY KEY (id), 
    CONSTRAINT ck_tontines_frequency_valid CHECK (frequency IN ('daily', 'weekly', 'monthly')), 
    CONSTRAINT ck_tontines_amount_positive CHECK (contribution_amount > 0), 
    CONSTRAINT fk_tontines_shop_id_shops FOREIGN KEY(shop_id) REFERENCES shops (id) ON DELETE CASCADE
);

CREATE INDEX ix_tontines_shop_seq ON tontines (shop_id, server_seq);

CREATE TABLE trust_scores (
    id UUID NOT NULL, 
    shop_id UUID NOT NULL, 
    score INTEGER NOT NULL, 
    level VARCHAR(16) NOT NULL, 
    factors JSONB NOT NULL, 
    computed_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    shared_with_consent BOOLEAN DEFAULT false NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_trust_scores PRIMARY KEY (id), 
    CONSTRAINT ck_trust_scores_score_range CHECK (score BETWEEN 0 AND 100), 
    CONSTRAINT fk_trust_scores_shop_id_shops FOREIGN KEY(shop_id) REFERENCES shops (id) ON DELETE CASCADE
);

CREATE INDEX ix_trust_scores_shop_id ON trust_scores (shop_id);

CREATE TABLE group_order_participants (
    id UUID NOT NULL, 
    group_order_id UUID NOT NULL, 
    shop_id UUID NOT NULL, 
    qty INTEGER NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_group_order_participants PRIMARY KEY (id), 
    CONSTRAINT fk_group_order_participants_group_order_id_group_orders FOREIGN KEY(group_order_id) REFERENCES group_orders (id) ON DELETE CASCADE, 
    CONSTRAINT fk_group_order_participants_shop_id_shops FOREIGN KEY(shop_id) REFERENCES shops (id) ON DELETE CASCADE, 
    CONSTRAINT uq_group_order_participants_group_order_id_shop_id UNIQUE (group_order_id, shop_id)
);

CREATE TABLE sales (
    customer_id UUID, 
    total BIGINT NOT NULL, 
    payment_method VARCHAR(16) NOT NULL, 
    sold_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    note VARCHAR(200), 
    reverses_id UUID, 
    id UUID NOT NULL, 
    deleted_at TIMESTAMP WITH TIME ZONE, 
    version INTEGER DEFAULT 1 NOT NULL, 
    device_id VARCHAR(64), 
    server_seq BIGINT DEFAULT nextval('sync_seq') NOT NULL, 
    shop_id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_sales PRIMARY KEY (id), 
    CONSTRAINT ck_sales_payment_method_valid CHECK (payment_method IN ('cash', 'wave', 'orange_money', 'credit')), 
    CONSTRAINT ck_sales_total_positive CHECK (total >= 0), 
    CONSTRAINT fk_sales_customer_id_customers FOREIGN KEY(customer_id) REFERENCES customers (id) ON DELETE SET NULL, 
    CONSTRAINT fk_sales_reverses_id_sales FOREIGN KEY(reverses_id) REFERENCES sales (id) ON DELETE RESTRICT, 
    CONSTRAINT fk_sales_shop_id_shops FOREIGN KEY(shop_id) REFERENCES shops (id) ON DELETE CASCADE, 
    CONSTRAINT uq_sales_reverses_id UNIQUE (reverses_id)
);

CREATE INDEX ix_sales_shop_seq ON sales (shop_id, server_seq);

CREATE INDEX ix_sales_shop_sold_at ON sales (shop_id, sold_at);

CREATE TABLE tontine_members (
    tontine_id UUID NOT NULL, 
    name VARCHAR(80) NOT NULL, 
    phone VARCHAR(16), 
    turn_order INTEGER NOT NULL, 
    id UUID NOT NULL, 
    deleted_at TIMESTAMP WITH TIME ZONE, 
    version INTEGER DEFAULT 1 NOT NULL, 
    device_id VARCHAR(64), 
    server_seq BIGINT DEFAULT nextval('sync_seq') NOT NULL, 
    shop_id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_tontine_members PRIMARY KEY (id), 
    CONSTRAINT fk_tontine_members_shop_id_shops FOREIGN KEY(shop_id) REFERENCES shops (id) ON DELETE CASCADE, 
    CONSTRAINT fk_tontine_members_tontine_id_tontines FOREIGN KEY(tontine_id) REFERENCES tontines (id) ON DELETE CASCADE
);

CREATE INDEX ix_tontine_members_shop_seq ON tontine_members (shop_id, server_seq);

CREATE INDEX ix_tontine_members_tontine_id ON tontine_members (tontine_id);

CREATE TABLE contributions (
    member_id UUID NOT NULL, 
    round_no INTEGER NOT NULL, 
    amount BIGINT NOT NULL, 
    due_date DATE NOT NULL, 
    paid_at TIMESTAMP WITH TIME ZONE, 
    status VARCHAR(8) DEFAULT 'due' NOT NULL, 
    id UUID NOT NULL, 
    deleted_at TIMESTAMP WITH TIME ZONE, 
    version INTEGER DEFAULT 1 NOT NULL, 
    device_id VARCHAR(64), 
    server_seq BIGINT DEFAULT nextval('sync_seq') NOT NULL, 
    shop_id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_contributions PRIMARY KEY (id), 
    CONSTRAINT fk_contributions_member_id_tontine_members FOREIGN KEY(member_id) REFERENCES tontine_members (id) ON DELETE CASCADE, 
    CONSTRAINT fk_contributions_shop_id_shops FOREIGN KEY(shop_id) REFERENCES shops (id) ON DELETE CASCADE, 
    CONSTRAINT uq_contributions_member_id_round_no UNIQUE (member_id, round_no)
);

CREATE INDEX ix_contributions_shop_seq ON contributions (shop_id, server_seq);

CREATE TABLE debts (
    customer_id UUID NOT NULL, 
    sale_id UUID, 
    amount_initial BIGINT NOT NULL, 
    amount_remaining BIGINT NOT NULL, 
    due_date DATE, 
    status VARCHAR(8) DEFAULT 'open' NOT NULL, 
    last_reminder_at TIMESTAMP WITH TIME ZONE, 
    id UUID NOT NULL, 
    deleted_at TIMESTAMP WITH TIME ZONE, 
    version INTEGER DEFAULT 1 NOT NULL, 
    device_id VARCHAR(64), 
    server_seq BIGINT DEFAULT nextval('sync_seq') NOT NULL, 
    shop_id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_debts PRIMARY KEY (id), 
    CONSTRAINT ck_debts_status_valid CHECK (status IN ('open', 'partial', 'paid', 'late')), 
    CONSTRAINT ck_debts_amounts_coherent CHECK (amount_initial > 0 AND amount_remaining >= 0 AND amount_remaining <= amount_initial), 
    CONSTRAINT fk_debts_customer_id_customers FOREIGN KEY(customer_id) REFERENCES customers (id) ON DELETE RESTRICT, 
    CONSTRAINT fk_debts_sale_id_sales FOREIGN KEY(sale_id) REFERENCES sales (id) ON DELETE SET NULL, 
    CONSTRAINT fk_debts_shop_id_shops FOREIGN KEY(shop_id) REFERENCES shops (id) ON DELETE CASCADE
);

CREATE INDEX ix_debts_customer_id ON debts (customer_id);

CREATE INDEX ix_debts_shop_seq ON debts (shop_id, server_seq);

CREATE INDEX ix_debts_shop_status_due ON debts (shop_id, status, due_date);

CREATE TABLE receipts (
    sale_id UUID NOT NULL, 
    number VARCHAR(24) NOT NULL, 
    pdf_path TEXT, 
    id UUID NOT NULL, 
    deleted_at TIMESTAMP WITH TIME ZONE, 
    version INTEGER DEFAULT 1 NOT NULL, 
    device_id VARCHAR(64), 
    server_seq BIGINT DEFAULT nextval('sync_seq') NOT NULL, 
    shop_id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_receipts PRIMARY KEY (id), 
    CONSTRAINT fk_receipts_sale_id_sales FOREIGN KEY(sale_id) REFERENCES sales (id) ON DELETE CASCADE, 
    CONSTRAINT fk_receipts_shop_id_shops FOREIGN KEY(shop_id) REFERENCES shops (id) ON DELETE CASCADE
);

CREATE INDEX ix_receipts_sale_id ON receipts (sale_id);

CREATE INDEX ix_receipts_shop_number ON receipts (shop_id, number);

CREATE INDEX ix_receipts_shop_seq ON receipts (shop_id, server_seq);

CREATE TABLE sale_items (
    sale_id UUID NOT NULL, 
    product_id UUID, 
    label VARCHAR(80) NOT NULL, 
    qty INTEGER NOT NULL, 
    unit_price BIGINT NOT NULL, 
    unit_cost BIGINT DEFAULT 0 NOT NULL, 
    id UUID NOT NULL, 
    deleted_at TIMESTAMP WITH TIME ZONE, 
    version INTEGER DEFAULT 1 NOT NULL, 
    device_id VARCHAR(64), 
    server_seq BIGINT DEFAULT nextval('sync_seq') NOT NULL, 
    shop_id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_sale_items PRIMARY KEY (id), 
    CONSTRAINT ck_sale_items_qty_price_positive CHECK (qty > 0 AND unit_price >= 0), 
    CONSTRAINT fk_sale_items_product_id_products FOREIGN KEY(product_id) REFERENCES products (id) ON DELETE SET NULL, 
    CONSTRAINT fk_sale_items_sale_id_sales FOREIGN KEY(sale_id) REFERENCES sales (id) ON DELETE CASCADE, 
    CONSTRAINT fk_sale_items_shop_id_shops FOREIGN KEY(shop_id) REFERENCES shops (id) ON DELETE CASCADE
);

CREATE INDEX ix_sale_items_sale_id ON sale_items (sale_id);

CREATE INDEX ix_sale_items_shop_seq ON sale_items (shop_id, server_seq);

CREATE TABLE payments (
    debt_id UUID NOT NULL, 
    amount BIGINT NOT NULL, 
    method VARCHAR(16) NOT NULL, 
    paid_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    reverses_id UUID, 
    id UUID NOT NULL, 
    deleted_at TIMESTAMP WITH TIME ZONE, 
    version INTEGER DEFAULT 1 NOT NULL, 
    device_id VARCHAR(64), 
    server_seq BIGINT DEFAULT nextval('sync_seq') NOT NULL, 
    shop_id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_payments PRIMARY KEY (id), 
    CONSTRAINT ck_payments_method_valid CHECK (method IN ('cash', 'wave', 'orange_money')), 
    CONSTRAINT ck_payments_amount_positive CHECK (amount > 0), 
    CONSTRAINT fk_payments_debt_id_debts FOREIGN KEY(debt_id) REFERENCES debts (id) ON DELETE RESTRICT, 
    CONSTRAINT fk_payments_reverses_id_payments FOREIGN KEY(reverses_id) REFERENCES payments (id) ON DELETE RESTRICT, 
    CONSTRAINT fk_payments_shop_id_shops FOREIGN KEY(shop_id) REFERENCES shops (id) ON DELETE CASCADE, 
    CONSTRAINT uq_payments_reverses_id UNIQUE (reverses_id)
);

CREATE INDEX ix_payments_debt_id ON payments (debt_id);

CREATE INDEX ix_payments_shop_seq ON payments (shop_id, server_seq);

CREATE TABLE reminders (
    debt_id UUID NOT NULL, 
    channel VARCHAR(8) NOT NULL, 
    status VARCHAR(24) DEFAULT 'pending' NOT NULL, 
    sent_at TIMESTAMP WITH TIME ZONE, 
    provider_ref VARCHAR(128), 
    id UUID NOT NULL, 
    deleted_at TIMESTAMP WITH TIME ZONE, 
    version INTEGER DEFAULT 1 NOT NULL, 
    device_id VARCHAR(64), 
    server_seq BIGINT DEFAULT nextval('sync_seq') NOT NULL, 
    shop_id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_reminders PRIMARY KEY (id), 
    CONSTRAINT ck_reminders_channel_valid CHECK (channel IN ('sms', 'whatsapp')), 
    CONSTRAINT ck_reminders_status_valid CHECK (status IN ('pending', 'sent', 'failed', 'skipped_no_consent')), 
    CONSTRAINT fk_reminders_debt_id_debts FOREIGN KEY(debt_id) REFERENCES debts (id) ON DELETE CASCADE, 
    CONSTRAINT fk_reminders_shop_id_shops FOREIGN KEY(shop_id) REFERENCES shops (id) ON DELETE CASCADE
);

CREATE INDEX ix_reminders_debt_id ON reminders (debt_id);

CREATE INDEX ix_reminders_shop_seq ON reminders (shop_id, server_seq);

CREATE INDEX ix_reminders_status ON reminders (status);

UPDATE alembic_version SET version_num='0002' WHERE alembic_version.version_num = '0001';

-- Running upgrade 0002 -> 0003

CREATE OR REPLACE FUNCTION forbid_financial_update() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
            IF pg_trigger_depth() > 1 THEN
                NEW.server_seq := nextval('sync_seq');
                RETURN NEW;
            END IF;
            RAISE EXCEPTION USING
                MESSAGE = 'Écriture financière immuable (' || TG_TABLE_NAME
                    || ') : créer une écriture d''annulation',
                ERRCODE = 'check_violation';
        END;
        $$;;

CREATE TRIGGER trg_products_sync_seq BEFORE UPDATE ON products FOR EACH ROW EXECUTE FUNCTION bump_sync_seq();

CREATE TRIGGER trg_customers_sync_seq BEFORE UPDATE ON customers FOR EACH ROW EXECUTE FUNCTION bump_sync_seq();

CREATE TRIGGER trg_debts_sync_seq BEFORE UPDATE ON debts FOR EACH ROW EXECUTE FUNCTION bump_sync_seq();

CREATE TRIGGER trg_reminders_sync_seq BEFORE UPDATE ON reminders FOR EACH ROW EXECUTE FUNCTION bump_sync_seq();

CREATE TRIGGER trg_receipts_sync_seq BEFORE UPDATE ON receipts FOR EACH ROW EXECUTE FUNCTION bump_sync_seq();

CREATE TRIGGER trg_tontines_sync_seq BEFORE UPDATE ON tontines FOR EACH ROW EXECUTE FUNCTION bump_sync_seq();

CREATE TRIGGER trg_tontine_members_sync_seq BEFORE UPDATE ON tontine_members FOR EACH ROW EXECUTE FUNCTION bump_sync_seq();

CREATE TRIGGER trg_contributions_sync_seq BEFORE UPDATE ON contributions FOR EACH ROW EXECUTE FUNCTION bump_sync_seq();

CREATE TRIGGER trg_goals_sync_seq BEFORE UPDATE ON goals FOR EACH ROW EXECUTE FUNCTION bump_sync_seq();

CREATE TRIGGER trg_sales_immutable BEFORE UPDATE ON sales FOR EACH ROW EXECUTE FUNCTION forbid_financial_update();

CREATE TRIGGER trg_sale_items_immutable BEFORE UPDATE ON sale_items FOR EACH ROW EXECUTE FUNCTION forbid_financial_update();

CREATE TRIGGER trg_expenses_immutable BEFORE UPDATE ON expenses FOR EACH ROW EXECUTE FUNCTION forbid_financial_update();

CREATE TRIGGER trg_payments_immutable BEFORE UPDATE ON payments FOR EACH ROW EXECUTE FUNCTION forbid_financial_update();

CREATE OR REPLACE FUNCTION touch_updated_at() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN NEW.updated_at := now(); RETURN NEW; END;
        $$;;

CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TRIGGER trg_shops_updated_at BEFORE UPDATE ON shops FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TRIGGER trg_devices_updated_at BEFORE UPDATE ON devices FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TRIGGER trg_subscriptions_updated_at BEFORE UPDATE ON subscriptions FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

ALTER TABLE users ENABLE ROW LEVEL SECURITY;

ALTER TABLE shops ENABLE ROW LEVEL SECURITY;

ALTER TABLE devices ENABLE ROW LEVEL SECURITY;

ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;

ALTER TABLE sync_batches ENABLE ROW LEVEL SECURITY;

ALTER TABLE products ENABLE ROW LEVEL SECURITY;

ALTER TABLE customers ENABLE ROW LEVEL SECURITY;

ALTER TABLE debts ENABLE ROW LEVEL SECURITY;

ALTER TABLE reminders ENABLE ROW LEVEL SECURITY;

ALTER TABLE receipts ENABLE ROW LEVEL SECURITY;

ALTER TABLE tontines ENABLE ROW LEVEL SECURITY;

ALTER TABLE tontine_members ENABLE ROW LEVEL SECURITY;

ALTER TABLE contributions ENABLE ROW LEVEL SECURITY;

ALTER TABLE goals ENABLE ROW LEVEL SECURITY;

ALTER TABLE sales ENABLE ROW LEVEL SECURITY;

ALTER TABLE sale_items ENABLE ROW LEVEL SECURITY;

ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;

ALTER TABLE payments ENABLE ROW LEVEL SECURITY;

ALTER TABLE trust_scores ENABLE ROW LEVEL SECURITY;

ALTER TABLE group_orders ENABLE ROW LEVEL SECURITY;

ALTER TABLE group_order_participants ENABLE ROW LEVEL SECURITY;

ALTER TABLE trainings ENABLE ROW LEVEL SECURITY;

ALTER TABLE training_progress ENABLE ROW LEVEL SECURITY;

ALTER TABLE badges ENABLE ROW LEVEL SECURITY;

ALTER TABLE shop_badges ENABLE ROW LEVEL SECURITY;

ALTER TABLE alembic_version ENABLE ROW LEVEL SECURITY;

DO $$
        DECLARE r text;
        BEGIN
            FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
                    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ' || quote_ident(r);
                    EXECUTE 'REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM ' || quote_ident(r);
                    EXECUTE 'REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM ' || quote_ident(r);
                END IF;
            END LOOP;
        END $$;;

UPDATE alembic_version SET version_num='0003' WHERE alembic_version.version_num = '0002';

-- Running upgrade 0003 -> 0004

CREATE TABLE listings (
    id UUID NOT NULL, 
    seller_id UUID NOT NULL, 
    title VARCHAR(80) NOT NULL, 
    category VARCHAR(16) NOT NULL, 
    condition VARCHAR(10) NOT NULL, 
    description TEXT DEFAULT '' NOT NULL, 
    price BIGINT NOT NULL, 
    delivery_fee INTEGER DEFAULT 0 NOT NULL, 
    city VARCHAR(60) NOT NULL, 
    zone VARCHAR(80), 
    accepts_cash_on_delivery BOOLEAN DEFAULT true NOT NULL, 
    accepts_online BOOLEAN DEFAULT false NOT NULL, 
    status VARCHAR(8) DEFAULT 'draft' NOT NULL, 
    views INTEGER DEFAULT 0 NOT NULL, 
    published_at TIMESTAMP WITH TIME ZONE, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_listings PRIMARY KEY (id), 
    CONSTRAINT ck_listings_condition_valid CHECK (condition IN ('new', 'like_new', 'good', 'used')), 
    CONSTRAINT ck_listings_status_valid CHECK (status IN ('draft', 'active', 'sold', 'removed')), 
    CONSTRAINT ck_listings_delivery_fee_positive CHECK (delivery_fee >= 0), 
    CONSTRAINT ck_listings_price_positive CHECK (price > 0), 
    CONSTRAINT fk_listings_seller_id_users FOREIGN KEY(seller_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX ix_listings_browse ON listings (status, category, created_at);

CREATE INDEX ix_listings_seller_id ON listings (seller_id);

CREATE TABLE conversations (
    id UUID NOT NULL, 
    listing_id UUID NOT NULL, 
    buyer_id UUID NOT NULL, 
    seller_id UUID NOT NULL, 
    buyer_phone_shared BOOLEAN DEFAULT false NOT NULL, 
    seller_phone_shared BOOLEAN DEFAULT false NOT NULL, 
    last_message_at TIMESTAMP WITH TIME ZONE, 
    buyer_read_at TIMESTAMP WITH TIME ZONE, 
    seller_read_at TIMESTAMP WITH TIME ZONE, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_conversations PRIMARY KEY (id), 
    CONSTRAINT fk_conversations_buyer_id_users FOREIGN KEY(buyer_id) REFERENCES users (id) ON DELETE CASCADE, 
    CONSTRAINT fk_conversations_listing_id_listings FOREIGN KEY(listing_id) REFERENCES listings (id) ON DELETE CASCADE, 
    CONSTRAINT fk_conversations_seller_id_users FOREIGN KEY(seller_id) REFERENCES users (id) ON DELETE CASCADE, 
    CONSTRAINT uq_conversations_listing_id_buyer_id UNIQUE (listing_id, buyer_id)
);

CREATE INDEX ix_conversations_buyer_id ON conversations (buyer_id);

CREATE INDEX ix_conversations_seller_id ON conversations (seller_id);

CREATE TABLE listing_photos (
    id UUID NOT NULL, 
    owner_id UUID NOT NULL, 
    listing_id UUID, 
    position INTEGER DEFAULT 0 NOT NULL, 
    data BYTEA NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_listing_photos PRIMARY KEY (id), 
    CONSTRAINT fk_listing_photos_listing_id_listings FOREIGN KEY(listing_id) REFERENCES listings (id) ON DELETE CASCADE, 
    CONSTRAINT fk_listing_photos_owner_id_users FOREIGN KEY(owner_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX ix_listing_photos_listing_id ON listing_photos (listing_id);

CREATE INDEX ix_listing_photos_owner_id ON listing_photos (owner_id);

CREATE TABLE listing_reports (
    id UUID NOT NULL, 
    listing_id UUID NOT NULL, 
    reporter_id UUID NOT NULL, 
    reason VARCHAR(20) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_listing_reports PRIMARY KEY (id), 
    CONSTRAINT fk_listing_reports_listing_id_listings FOREIGN KEY(listing_id) REFERENCES listings (id) ON DELETE CASCADE, 
    CONSTRAINT fk_listing_reports_reporter_id_users FOREIGN KEY(reporter_id) REFERENCES users (id) ON DELETE CASCADE, 
    CONSTRAINT uq_listing_reports_listing_id_reporter_id UNIQUE (listing_id, reporter_id)
);

CREATE TABLE orders (
    id UUID NOT NULL, 
    listing_id UUID NOT NULL, 
    buyer_id UUID NOT NULL, 
    seller_id UUID NOT NULL, 
    price BIGINT NOT NULL, 
    delivery_fee INTEGER NOT NULL, 
    total BIGINT NOT NULL, 
    payment_method VARCHAR(16) NOT NULL, 
    delivery_address VARCHAR(200) NOT NULL, 
    buyer_phone VARCHAR(20) NOT NULL, 
    status VARCHAR(10) DEFAULT 'pending' NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_orders PRIMARY KEY (id), 
    CONSTRAINT ck_orders_payment_method_valid CHECK (payment_method IN ('cash_on_delivery', 'online')), 
    CONSTRAINT ck_orders_status_valid CHECK (status IN ('pending', 'confirmed', 'completed', 'cancelled')), 
    CONSTRAINT fk_orders_buyer_id_users FOREIGN KEY(buyer_id) REFERENCES users (id) ON DELETE CASCADE, 
    CONSTRAINT fk_orders_listing_id_listings FOREIGN KEY(listing_id) REFERENCES listings (id) ON DELETE CASCADE, 
    CONSTRAINT fk_orders_seller_id_users FOREIGN KEY(seller_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX ix_orders_buyer_id ON orders (buyer_id);

CREATE INDEX ix_orders_seller_id ON orders (seller_id);

CREATE TABLE messages (
    id UUID NOT NULL, 
    conversation_id UUID NOT NULL, 
    sender_id UUID NOT NULL, 
    body VARCHAR(1000) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_messages PRIMARY KEY (id), 
    CONSTRAINT fk_messages_conversation_id_conversations FOREIGN KEY(conversation_id) REFERENCES conversations (id) ON DELETE CASCADE, 
    CONSTRAINT fk_messages_sender_id_users FOREIGN KEY(sender_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX ix_messages_conversation ON messages (conversation_id, created_at);

ALTER TABLE listings ENABLE ROW LEVEL SECURITY;

ALTER TABLE listing_photos ENABLE ROW LEVEL SECURITY;

ALTER TABLE conversations ENABLE ROW LEVEL SECURITY;

ALTER TABLE messages ENABLE ROW LEVEL SECURITY;

ALTER TABLE orders ENABLE ROW LEVEL SECURITY;

ALTER TABLE listing_reports ENABLE ROW LEVEL SECURITY;

DO $$
        DECLARE r text;
        BEGIN
            FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
                    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ' || quote_ident(r);
                END IF;
            END LOOP;
        END $$;;

UPDATE alembic_version SET version_num='0004' WHERE alembic_version.version_num = '0003';

-- Running upgrade 0004 -> 0005

CREATE TABLE online_payments (
    id UUID NOT NULL, 
    user_id UUID NOT NULL, 
    kind VARCHAR(12) NOT NULL, 
    order_id UUID, 
    months INTEGER, 
    amount BIGINT NOT NULL, 
    provider VARCHAR(16) NOT NULL, 
    provider_token VARCHAR(64), 
    checkout_url TEXT, 
    status VARCHAR(10) DEFAULT 'pending' NOT NULL, 
    receipt_url TEXT, 
    completed_at TIMESTAMP WITH TIME ZONE, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_online_payments PRIMARY KEY (id), 
    CONSTRAINT ck_online_payments_kind_valid CHECK (kind IN ('order', 'subscription')), 
    CONSTRAINT ck_online_payments_status_valid CHECK (status IN ('pending', 'completed', 'cancelled', 'failed')), 
    CONSTRAINT ck_online_payments_amount_positive CHECK (amount > 0), 
    CONSTRAINT fk_online_payments_order_id_orders FOREIGN KEY(order_id) REFERENCES orders (id) ON DELETE CASCADE, 
    CONSTRAINT fk_online_payments_user_id_users FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
    CONSTRAINT uq_online_payments_provider_token UNIQUE (provider_token)
);

CREATE INDEX ix_online_payments_order_id ON online_payments (order_id);

CREATE INDEX ix_online_payments_user_id ON online_payments (user_id);

ALTER TABLE orders ADD COLUMN paid_at TIMESTAMP WITH TIME ZONE;

ALTER TABLE orders DROP CONSTRAINT ck_orders_status_valid;

ALTER TABLE orders ADD CONSTRAINT ck_orders_status_valid CHECK (status IN ('unpaid', 'pending', 'confirmed', 'completed', 'cancelled'));

ALTER TABLE online_payments ENABLE ROW LEVEL SECURITY;

DO $$
        DECLARE r text;
        BEGIN
            FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
                    EXECUTE 'REVOKE ALL ON online_payments FROM ' || quote_ident(r);
                END IF;
            END LOOP;
        END $$;;

UPDATE alembic_version SET version_num='0005' WHERE alembic_version.version_num = '0004';

-- Running upgrade 0005 -> 0006

CREATE TABLE user_blocks (
    blocker_id UUID NOT NULL, 
    blocked_id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_user_blocks PRIMARY KEY (blocker_id, blocked_id), 
    CONSTRAINT ck_user_blocks_not_self CHECK (blocker_id <> blocked_id), 
    CONSTRAINT fk_user_blocks_blocked_id_users FOREIGN KEY(blocked_id) REFERENCES users (id) ON DELETE CASCADE, 
    CONSTRAINT fk_user_blocks_blocker_id_users FOREIGN KEY(blocker_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX ix_user_blocks_blocked_id ON user_blocks (blocked_id);

CREATE TABLE user_reports (
    id UUID NOT NULL, 
    reporter_id UUID NOT NULL, 
    reported_id UUID NOT NULL, 
    conversation_id UUID, 
    reason VARCHAR(20) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_user_reports PRIMARY KEY (id), 
    CONSTRAINT ck_user_reports_not_self CHECK (reporter_id <> reported_id), 
    CONSTRAINT fk_user_reports_conversation_id_conversations FOREIGN KEY(conversation_id) REFERENCES conversations (id) ON DELETE SET NULL, 
    CONSTRAINT fk_user_reports_reported_id_users FOREIGN KEY(reported_id) REFERENCES users (id) ON DELETE CASCADE, 
    CONSTRAINT fk_user_reports_reporter_id_users FOREIGN KEY(reporter_id) REFERENCES users (id) ON DELETE CASCADE, 
    CONSTRAINT uq_user_reports_reporter_id_reported_id UNIQUE (reporter_id, reported_id)
);

CREATE INDEX ix_user_reports_reported_id ON user_reports (reported_id);

ALTER TABLE user_blocks ENABLE ROW LEVEL SECURITY;

ALTER TABLE user_reports ENABLE ROW LEVEL SECURITY;

DO $$
        DECLARE r text;
        BEGIN
            FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
                    EXECUTE 'REVOKE ALL ON user_blocks, user_reports FROM ' || quote_ident(r);
                END IF;
            END LOOP;
        END $$;;

UPDATE alembic_version SET version_num='0006' WHERE alembic_version.version_num = '0005';

-- Running upgrade 0006 -> 0007

ALTER TABLE shops ADD COLUMN address VARCHAR(160);

ALTER TABLE shops ADD COLUMN email VARCHAR(120);

ALTER TABLE shops ADD COLUMN ninea VARCHAR(20);

ALTER TABLE shops ADD COLUMN rccm VARCHAR(40);

ALTER TABLE shops ADD COLUMN logo TEXT;

ALTER TABLE expenses ADD COLUMN method VARCHAR(16);

ALTER TABLE expenses ADD CONSTRAINT ck_expenses_method_valid CHECK (method IN ('cash', 'wave', 'orange_money'));

UPDATE alembic_version SET version_num='0007' WHERE alembic_version.version_num = '0006';

-- Running upgrade 0007 -> 0008

ALTER TABLE sales DROP CONSTRAINT ck_sales_payment_method_valid;

ALTER TABLE sales ADD CONSTRAINT ck_sales_payment_method_valid CHECK (payment_method IN ('cash', 'wave', 'orange_money', 'credit', 'mixed'));

CREATE TABLE sale_payments (
    sale_id UUID NOT NULL, 
    method VARCHAR(16) NOT NULL, 
    amount BIGINT NOT NULL, 
    id UUID NOT NULL, 
    deleted_at TIMESTAMP WITH TIME ZONE, 
    version INTEGER DEFAULT 1 NOT NULL, 
    device_id VARCHAR(64), 
    server_seq BIGINT DEFAULT nextval('sync_seq') NOT NULL, 
    shop_id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_sale_payments PRIMARY KEY (id), 
    CONSTRAINT ck_sale_payments_amount_positive CHECK (amount > 0), 
    CONSTRAINT ck_sale_payments_method_valid CHECK (method IN ('cash', 'wave', 'orange_money')), 
    CONSTRAINT fk_sale_payments_sale_id_sales FOREIGN KEY(sale_id) REFERENCES sales (id) ON DELETE CASCADE, 
    CONSTRAINT fk_sale_payments_shop_id_shops FOREIGN KEY(shop_id) REFERENCES shops (id) ON DELETE CASCADE
);

CREATE INDEX ix_sale_payments_sale_id ON sale_payments (sale_id);

CREATE INDEX ix_sale_payments_shop_seq ON sale_payments (shop_id, server_seq);

CREATE TRIGGER trg_sale_payments_immutable BEFORE UPDATE ON sale_payments FOR EACH ROW EXECUTE FUNCTION forbid_financial_update();

ALTER TABLE sale_payments ENABLE ROW LEVEL SECURITY;

DO $$
        DECLARE r text;
        BEGIN
            FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
                    EXECUTE 'REVOKE ALL ON TABLE sale_payments FROM ' || quote_ident(r);
                END IF;
            END LOOP;
        END $$;;

UPDATE alembic_version SET version_num='0008' WHERE alembic_version.version_num = '0007';

-- Running upgrade 0008 -> 0009

CREATE TABLE cash_closings (
    period_start TIMESTAMP WITH TIME ZONE NOT NULL, 
    closed_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    opening_cash BIGINT NOT NULL, 
    cash_in BIGINT NOT NULL, 
    cash_out BIGINT NOT NULL, 
    expected_cash BIGINT NOT NULL, 
    counted_cash BIGINT NOT NULL, 
    withdrawn BIGINT DEFAULT 0 NOT NULL, 
    note VARCHAR(200), 
    replaces_id UUID, 
    id UUID NOT NULL, 
    deleted_at TIMESTAMP WITH TIME ZONE, 
    version INTEGER DEFAULT 1 NOT NULL, 
    device_id VARCHAR(64), 
    server_seq BIGINT DEFAULT nextval('sync_seq') NOT NULL, 
    shop_id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_cash_closings PRIMARY KEY (id), 
    CONSTRAINT ck_cash_closings_expected_valid CHECK (expected_cash = opening_cash + cash_in - cash_out), 
    CONSTRAINT ck_cash_closings_amounts_positive CHECK (opening_cash >= 0 AND cash_in >= 0 AND cash_out >= 0 AND counted_cash >= 0), 
    CONSTRAINT ck_cash_closings_period_valid CHECK (period_start <= closed_at), 
    CONSTRAINT ck_cash_closings_withdrawn_valid CHECK (withdrawn >= 0 AND withdrawn <= counted_cash), 
    CONSTRAINT fk_cash_closings_replaces_id_cash_closings FOREIGN KEY(replaces_id) REFERENCES cash_closings (id) ON DELETE RESTRICT, 
    CONSTRAINT fk_cash_closings_shop_id_shops FOREIGN KEY(shop_id) REFERENCES shops (id) ON DELETE CASCADE, 
    CONSTRAINT uq_cash_closings_replaces_id UNIQUE (replaces_id)
);

CREATE INDEX ix_cash_closings_shop_closed_at ON cash_closings (shop_id, closed_at);

CREATE INDEX ix_cash_closings_shop_seq ON cash_closings (shop_id, server_seq);

CREATE TRIGGER trg_cash_closings_immutable BEFORE UPDATE ON cash_closings FOR EACH ROW EXECUTE FUNCTION forbid_financial_update();

ALTER TABLE cash_closings ENABLE ROW LEVEL SECURITY;

DO $$
        DECLARE r text;
        BEGIN
            FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
                    EXECUTE 'REVOKE ALL ON TABLE cash_closings FROM ' || quote_ident(r);
                END IF;
            END LOOP;
        END $$;;

UPDATE alembic_version SET version_num='0009' WHERE alembic_version.version_num = '0008';

-- Running upgrade 0009 -> 0010

CREATE TABLE stock_movements (
    product_id UUID NOT NULL, 
    kind VARCHAR(8) NOT NULL, 
    reason VARCHAR(8), 
    qty_delta INTEGER NOT NULL, 
    qty_before INTEGER, 
    unit_cost BIGINT DEFAULT 0 NOT NULL, 
    moved_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    note VARCHAR(200), 
    id UUID NOT NULL, 
    deleted_at TIMESTAMP WITH TIME ZONE, 
    version INTEGER DEFAULT 1 NOT NULL, 
    device_id VARCHAR(64), 
    server_seq BIGINT DEFAULT nextval('sync_seq') NOT NULL, 
    shop_id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_stock_movements PRIMARY KEY (id), 
    CONSTRAINT ck_stock_movements_reason_only_for_loss CHECK ((kind = 'loss') = (reason IS NOT NULL)), 
    CONSTRAINT ck_stock_movements_loss_negative CHECK (kind <> 'loss' OR qty_delta < 0), 
    CONSTRAINT ck_stock_movements_restock_positive CHECK (kind <> 'restock' OR qty_delta > 0), 
    CONSTRAINT ck_stock_movements_kind_valid CHECK (kind IN ('restock', 'loss', 'count', 'adjust')), 
    CONSTRAINT ck_stock_movements_qty_delta_not_zero CHECK (qty_delta <> 0 OR kind = 'count'), 
    CONSTRAINT ck_stock_movements_reason_valid CHECK (reason IN ('broken', 'expired', 'stolen', 'own_use', 'gift', 'other')), 
    CONSTRAINT ck_stock_movements_unit_cost_positive CHECK (unit_cost >= 0), 
    CONSTRAINT fk_stock_movements_product_id_products FOREIGN KEY(product_id) REFERENCES products (id) ON DELETE CASCADE, 
    CONSTRAINT fk_stock_movements_shop_id_shops FOREIGN KEY(shop_id) REFERENCES shops (id) ON DELETE CASCADE
);

CREATE INDEX ix_stock_movements_product ON stock_movements (product_id, moved_at);

CREATE INDEX ix_stock_movements_shop_moved_at ON stock_movements (shop_id, moved_at);

CREATE INDEX ix_stock_movements_shop_seq ON stock_movements (shop_id, server_seq);

CREATE TRIGGER trg_stock_movements_immutable BEFORE UPDATE ON stock_movements FOR EACH ROW EXECUTE FUNCTION forbid_financial_update();

ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;

DO $$
        DECLARE r text;
        BEGIN
            FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
                    EXECUTE 'REVOKE ALL ON TABLE stock_movements FROM ' || quote_ident(r);
                END IF;
            END LOOP;
        END $$;;

UPDATE alembic_version SET version_num='0010' WHERE alembic_version.version_num = '0009';

-- Running upgrade 0010 -> 0011

ALTER TABLE products ADD COLUMN wholesale_price BIGINT;

ALTER TABLE products ADD COLUMN wholesale_min_qty INTEGER;

ALTER TABLE products ADD CONSTRAINT ck_products_wholesale_pair CHECK ((wholesale_price IS NULL) = (wholesale_min_qty IS NULL));

ALTER TABLE products ADD CONSTRAINT ck_products_wholesale_valid CHECK (wholesale_price IS NULL OR (wholesale_price >= 0 AND wholesale_min_qty >= 2));

UPDATE alembic_version SET version_num='0011' WHERE alembic_version.version_num = '0010';

-- Running upgrade 0011 -> 0012

ALTER TABLE products ADD COLUMN barcode VARCHAR(32);

ALTER TABLE products ADD CONSTRAINT ck_products_barcode_not_empty CHECK (barcode <> '');

CREATE INDEX ix_products_shop_barcode ON products (shop_id, barcode);

UPDATE alembic_version SET version_num='0012' WHERE alembic_version.version_num = '0011';

-- Running upgrade 0012 -> 0013

CREATE TABLE suppliers (
    name VARCHAR(80) NOT NULL, 
    phone VARCHAR(16), 
    notes TEXT, 
    id UUID NOT NULL, 
    deleted_at TIMESTAMP WITH TIME ZONE, 
    version INTEGER DEFAULT 1 NOT NULL, 
    device_id VARCHAR(64), 
    server_seq BIGINT DEFAULT nextval('sync_seq') NOT NULL, 
    shop_id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_suppliers PRIMARY KEY (id), 
    CONSTRAINT fk_suppliers_shop_id_shops FOREIGN KEY(shop_id) REFERENCES shops (id) ON DELETE CASCADE
);

CREATE INDEX ix_suppliers_shop_seq ON suppliers (shop_id, server_seq);

CREATE TRIGGER trg_suppliers_sync_seq BEFORE UPDATE ON suppliers FOR EACH ROW EXECUTE FUNCTION bump_sync_seq();

ALTER TABLE suppliers ENABLE ROW LEVEL SECURITY;

DO $$
        DECLARE r text;
        BEGIN
            FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
                    EXECUTE 'REVOKE ALL ON TABLE suppliers FROM ' || quote_ident(r);
                END IF;
            END LOOP;
        END $$;;

CREATE TABLE supplier_purchases (
    supplier_id UUID NOT NULL, 
    amount BIGINT NOT NULL, 
    purchased_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    note VARCHAR(200), 
    reverses_id UUID, 
    id UUID NOT NULL, 
    deleted_at TIMESTAMP WITH TIME ZONE, 
    version INTEGER DEFAULT 1 NOT NULL, 
    device_id VARCHAR(64), 
    server_seq BIGINT DEFAULT nextval('sync_seq') NOT NULL, 
    shop_id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_supplier_purchases PRIMARY KEY (id), 
    CONSTRAINT ck_supplier_purchases_amount_positive CHECK (amount > 0), 
    CONSTRAINT fk_supplier_purchases_reverses_id_supplier_purchases FOREIGN KEY(reverses_id) REFERENCES supplier_purchases (id) ON DELETE RESTRICT, 
    CONSTRAINT fk_supplier_purchases_shop_id_shops FOREIGN KEY(shop_id) REFERENCES shops (id) ON DELETE CASCADE, 
    CONSTRAINT fk_supplier_purchases_supplier_id_suppliers FOREIGN KEY(supplier_id) REFERENCES suppliers (id) ON DELETE RESTRICT, 
    CONSTRAINT uq_supplier_purchases_reverses_id UNIQUE (reverses_id)
);

CREATE INDEX ix_supplier_purchases_shop_seq ON supplier_purchases (shop_id, server_seq);

CREATE INDEX ix_supplier_purchases_supplier ON supplier_purchases (supplier_id, purchased_at);

CREATE TRIGGER trg_supplier_purchases_immutable BEFORE UPDATE ON supplier_purchases FOR EACH ROW EXECUTE FUNCTION forbid_financial_update();

ALTER TABLE supplier_purchases ENABLE ROW LEVEL SECURITY;

DO $$
        DECLARE r text;
        BEGIN
            FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
                    EXECUTE 'REVOKE ALL ON TABLE supplier_purchases FROM ' || quote_ident(r);
                END IF;
            END LOOP;
        END $$;;

ALTER TABLE expenses ADD COLUMN supplier_id UUID;

ALTER TABLE expenses ADD CONSTRAINT fk_expenses_supplier_id_suppliers FOREIGN KEY(supplier_id) REFERENCES suppliers (id) ON DELETE RESTRICT;

ALTER TABLE expenses ADD CONSTRAINT ck_expenses_supplier_goods CHECK (supplier_id IS NULL OR (category = 'goods' AND wallet = 'business'));

CREATE INDEX ix_expenses_supplier ON expenses (supplier_id);

UPDATE alembic_version SET version_num='0013' WHERE alembic_version.version_num = '0012';

-- Running upgrade 0013 -> 0014

CREATE TABLE shop_members (
    id UUID NOT NULL, 
    shop_id UUID NOT NULL, 
    user_id UUID NOT NULL, 
    role VARCHAR(8) NOT NULL, 
    name VARCHAR(80) NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_shop_members PRIMARY KEY (id), 
    CONSTRAINT ck_shop_members_role_valid CHECK (role IN ('manager', 'seller')), 
    CONSTRAINT fk_shop_members_shop_id_shops FOREIGN KEY(shop_id) REFERENCES shops (id) ON DELETE CASCADE, 
    CONSTRAINT fk_shop_members_user_id_users FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
    CONSTRAINT uq_shop_members_shop_id_user_id UNIQUE (shop_id, user_id)
);

CREATE INDEX ix_shop_members_shop_id ON shop_members (shop_id);

CREATE INDEX ix_shop_members_user_id ON shop_members (user_id);

ALTER TABLE shop_members ENABLE ROW LEVEL SECURITY;

DO $$
        DECLARE r text;
        BEGIN
            FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
                    EXECUTE 'REVOKE ALL ON TABLE shop_members FROM ' || quote_ident(r);
                END IF;
            END LOOP;
        END $$;;

CREATE TABLE shop_invites (
    id UUID NOT NULL, 
    shop_id UUID NOT NULL, 
    code VARCHAR(8) NOT NULL, 
    role VARCHAR(8) NOT NULL, 
    name VARCHAR(80) NOT NULL, 
    created_by UUID NOT NULL, 
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    used_at TIMESTAMP WITH TIME ZONE, 
    used_by UUID, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_shop_invites PRIMARY KEY (id), 
    CONSTRAINT ck_shop_invites_role_valid CHECK (role IN ('manager', 'seller')), 
    CONSTRAINT fk_shop_invites_shop_id_shops FOREIGN KEY(shop_id) REFERENCES shops (id) ON DELETE CASCADE, 
    CONSTRAINT fk_shop_invites_created_by_users FOREIGN KEY(created_by) REFERENCES users (id) ON DELETE CASCADE, 
    CONSTRAINT fk_shop_invites_used_by_users FOREIGN KEY(used_by) REFERENCES users (id) ON DELETE SET NULL, 
    CONSTRAINT uq_shop_invites_code UNIQUE (code)
);

CREATE INDEX ix_shop_invites_shop_id ON shop_invites (shop_id);

ALTER TABLE shop_invites ENABLE ROW LEVEL SECURITY;

DO $$
        DECLARE r text;
        BEGIN
            FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
                    EXECUTE 'REVOKE ALL ON TABLE shop_invites FROM ' || quote_ident(r);
                END IF;
            END LOOP;
        END $$;;

ALTER TABLE sales ADD COLUMN created_by UUID;

ALTER TABLE sales ADD CONSTRAINT fk_sales_created_by_users FOREIGN KEY(created_by) REFERENCES users (id) ON DELETE SET NULL;

UPDATE alembic_version SET version_num='0014' WHERE alembic_version.version_num = '0013';

-- Running upgrade 0014 -> 0015

ALTER TABLE shops ADD COLUMN credit_limit BIGINT;

ALTER TABLE shops ADD COLUMN credit_limit_block BOOLEAN DEFAULT false NOT NULL;

UPDATE alembic_version SET version_num='0015' WHERE alembic_version.version_num = '0014';

-- Running upgrade 0015 -> 0016

ALTER TABLE products ADD COLUMN promo_price BIGINT;

ALTER TABLE products ADD COLUMN promo_until DATE;

ALTER TABLE products ADD CONSTRAINT ck_products_promo_valid CHECK (promo_price IS NULL OR promo_price >= 0);

ALTER TABLE products ADD CONSTRAINT ck_products_promo_until_price CHECK (promo_until IS NULL OR promo_price IS NOT NULL);

ALTER TABLE sales ADD COLUMN discount BIGINT DEFAULT 0 NOT NULL;

ALTER TABLE sales ADD CONSTRAINT ck_sales_discount_positive CHECK (discount >= 0);

ALTER TABLE sale_items ADD COLUMN original_price BIGINT;

ALTER TABLE sale_items ADD CONSTRAINT ck_sale_items_original_price_positive CHECK (original_price IS NULL OR original_price >= 0);

UPDATE alembic_version SET version_num='0016' WHERE alembic_version.version_num = '0015';

-- Running upgrade 0016 -> 0017

ALTER TABLE shops ADD COLUMN loyalty_every INTEGER;

ALTER TABLE shops ADD COLUMN loyalty_reward BIGINT;

ALTER TABLE shops ADD COLUMN loyalty_min_amount BIGINT DEFAULT 0 NOT NULL;

ALTER TABLE shops ADD CONSTRAINT ck_shops_loyalty_pair CHECK ((loyalty_every IS NULL) = (loyalty_reward IS NULL));

ALTER TABLE shops ADD CONSTRAINT ck_shops_loyalty_valid CHECK (loyalty_every IS NULL OR (loyalty_every BETWEEN 2 AND 100 AND loyalty_reward > 0));

ALTER TABLE shops ADD CONSTRAINT ck_shops_loyalty_min_positive CHECK (loyalty_min_amount >= 0);

ALTER TABLE sales ADD COLUMN loyalty_reward BOOLEAN DEFAULT false NOT NULL;

UPDATE alembic_version SET version_num='0017' WHERE alembic_version.version_num = '0016';

-- Running upgrade 0017 -> 0018

ALTER TABLE shops ADD COLUMN accepts_orders BOOLEAN DEFAULT false NOT NULL;

CREATE TABLE shop_orders (
    id UUID NOT NULL, 
    shop_id UUID NOT NULL, 
    number INTEGER NOT NULL, 
    customer_name VARCHAR(60) NOT NULL, 
    customer_phone VARCHAR(16) NOT NULL, 
    delivery BOOLEAN NOT NULL, 
    address VARCHAR(160), 
    note VARCHAR(300), 
    items JSONB NOT NULL, 
    total BIGINT NOT NULL, 
    status VARCHAR(10) DEFAULT 'new' NOT NULL, 
    sale_id UUID, 
    done_at TIMESTAMP WITH TIME ZONE, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_shop_orders PRIMARY KEY (id), 
    CONSTRAINT ck_shop_orders_status_valid CHECK (status IN ('new', 'ready', 'done', 'cancelled')), 
    CONSTRAINT ck_shop_orders_total_positive CHECK (total > 0), 
    CONSTRAINT ck_shop_orders_delivery_address CHECK (NOT delivery OR address IS NOT NULL), 
    CONSTRAINT fk_shop_orders_shop_id_shops FOREIGN KEY(shop_id) REFERENCES shops (id) ON DELETE CASCADE, 
    CONSTRAINT uq_shop_orders_shop_id_number UNIQUE (shop_id, number)
);

CREATE INDEX ix_shop_orders_shop_status ON shop_orders (shop_id, status);

ALTER TABLE shop_orders ENABLE ROW LEVEL SECURITY;

UPDATE alembic_version SET version_num='0018' WHERE alembic_version.version_num = '0017';

-- Running upgrade 0018 -> 0019

ALTER TABLE products ADD COLUMN supplier_id UUID;

ALTER TABLE products ADD CONSTRAINT fk_products_supplier_id_suppliers FOREIGN KEY(supplier_id) REFERENCES suppliers (id) ON DELETE SET NULL;

UPDATE alembic_version SET version_num='0019' WHERE alembic_version.version_num = '0018';

-- Running upgrade 0019 -> 0020

CREATE TABLE invoices (
    kind VARCHAR(8) NOT NULL, 
    number VARCHAR(24) NOT NULL, 
    customer_id UUID, 
    customer_name VARCHAR(80) NOT NULL, 
    customer_phone VARCHAR(16), 
    items TEXT NOT NULL, 
    discount BIGINT DEFAULT 0 NOT NULL, 
    total BIGINT NOT NULL, 
    issued_on DATE NOT NULL, 
    due_on DATE, 
    note VARCHAR(300), 
    status VARCHAR(10) DEFAULT 'open' NOT NULL, 
    sale_id UUID, 
    id UUID NOT NULL, 
    deleted_at TIMESTAMP WITH TIME ZONE, 
    version INTEGER DEFAULT 1 NOT NULL, 
    device_id VARCHAR(64), 
    server_seq BIGINT DEFAULT nextval('sync_seq') NOT NULL, 
    shop_id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_invoices PRIMARY KEY (id), 
    CONSTRAINT ck_invoices_kind_valid CHECK (kind IN ('quote', 'invoice')), 
    CONSTRAINT ck_invoices_status_valid CHECK (status IN ('open', 'done', 'cancelled')), 
    CONSTRAINT ck_invoices_amounts_positive CHECK (total >= 0 AND discount >= 0), 
    CONSTRAINT ck_invoices_due_after_issue CHECK (due_on IS NULL OR due_on >= issued_on), 
    CONSTRAINT ck_invoices_items_size CHECK (length(items) <= 20000), 
    CONSTRAINT fk_invoices_customer_id_customers FOREIGN KEY(customer_id) REFERENCES customers (id) ON DELETE SET NULL, 
    CONSTRAINT fk_invoices_sale_id_sales FOREIGN KEY(sale_id) REFERENCES sales (id) ON DELETE SET NULL, 
    CONSTRAINT fk_invoices_shop_id_shops FOREIGN KEY(shop_id) REFERENCES shops (id) ON DELETE CASCADE
);

CREATE INDEX ix_invoices_shop_seq ON invoices (shop_id, server_seq);

CREATE INDEX ix_invoices_shop_number ON invoices (shop_id, kind, number);

CREATE TRIGGER trg_invoices_sync_seq BEFORE UPDATE ON invoices FOR EACH ROW EXECUTE FUNCTION bump_sync_seq();

ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;

DO $$
        DECLARE r text;
        BEGIN
            FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
                    EXECUTE 'REVOKE ALL ON TABLE invoices FROM ' || quote_ident(r);
                END IF;
            END LOOP;
        END $$;;

UPDATE alembic_version SET version_num='0020' WHERE alembic_version.version_num = '0019';

-- Running upgrade 0020 -> 0021

ALTER TABLE customers ADD COLUMN promo_consent BOOLEAN DEFAULT false NOT NULL;

ALTER TABLE customers ADD COLUMN promo_consent_at TIMESTAMP WITH TIME ZONE;

CREATE TABLE campaigns (
    template VARCHAR(10) NOT NULL, 
    channel VARCHAR(10) NOT NULL, 
    message TEXT NOT NULL, 
    greeting BOOLEAN DEFAULT true NOT NULL, 
    product_id UUID, 
    recipients TEXT NOT NULL, 
    sent TEXT DEFAULT '[]' NOT NULL, 
    id UUID NOT NULL, 
    deleted_at TIMESTAMP WITH TIME ZONE, 
    version INTEGER DEFAULT 1 NOT NULL, 
    device_id VARCHAR(64), 
    server_seq BIGINT DEFAULT nextval('sync_seq') NOT NULL, 
    shop_id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_campaigns PRIMARY KEY (id), 
    CONSTRAINT ck_campaigns_template_valid CHECK (template IN ('promo', 'new', 'restock', 'holiday', 'free')), 
    CONSTRAINT ck_campaigns_channel_valid CHECK (channel IN ('whatsapp', 'sms')), 
    CONSTRAINT ck_campaigns_message_size CHECK (length(message) BETWEEN 1 AND 1000), 
    CONSTRAINT ck_campaigns_recipients_size CHECK (length(recipients) <= 60000), 
    CONSTRAINT ck_campaigns_sent_size CHECK (length(sent) <= 30000), 
    CONSTRAINT fk_campaigns_product_id_products FOREIGN KEY(product_id) REFERENCES products (id) ON DELETE SET NULL, 
    CONSTRAINT fk_campaigns_shop_id_shops FOREIGN KEY(shop_id) REFERENCES shops (id) ON DELETE CASCADE
);

CREATE INDEX ix_campaigns_shop_seq ON campaigns (shop_id, server_seq);

CREATE TRIGGER trg_campaigns_sync_seq BEFORE UPDATE ON campaigns FOR EACH ROW EXECUTE FUNCTION bump_sync_seq();

ALTER TABLE campaigns ENABLE ROW LEVEL SECURITY;

DO $$
        DECLARE r text;
        BEGIN
            FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
                    EXECUTE 'REVOKE ALL ON TABLE campaigns FROM ' || quote_ident(r);
                END IF;
            END LOOP;
        END $$;;

UPDATE alembic_version SET version_num='0021' WHERE alembic_version.version_num = '0020';

-- Running upgrade 0021 -> 0022

CREATE TABLE product_lots (
    product_id UUID NOT NULL, 
    qty INTEGER NOT NULL, 
    expires_on DATE NOT NULL, 
    id UUID NOT NULL, 
    deleted_at TIMESTAMP WITH TIME ZONE, 
    version INTEGER DEFAULT 1 NOT NULL, 
    device_id VARCHAR(64), 
    server_seq BIGINT DEFAULT nextval('sync_seq') NOT NULL, 
    shop_id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_product_lots PRIMARY KEY (id), 
    CONSTRAINT ck_product_lots_qty_range CHECK (qty > 0 AND qty <= 1000000), 
    CONSTRAINT fk_product_lots_product_id_products FOREIGN KEY(product_id) REFERENCES products (id) ON DELETE CASCADE, 
    CONSTRAINT fk_product_lots_shop_id_shops FOREIGN KEY(shop_id) REFERENCES shops (id) ON DELETE CASCADE
);

CREATE INDEX ix_product_lots_shop_seq ON product_lots (shop_id, server_seq);

CREATE INDEX ix_product_lots_product ON product_lots (product_id, expires_on);

CREATE TRIGGER trg_product_lots_sync_seq BEFORE UPDATE ON product_lots FOR EACH ROW EXECUTE FUNCTION bump_sync_seq();

ALTER TABLE product_lots ENABLE ROW LEVEL SECURITY;

DO $$
        DECLARE r text;
        BEGIN
            FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
                    EXECUTE 'REVOKE ALL ON TABLE product_lots FROM ' || quote_ident(r);
                END IF;
            END LOOP;
        END $$;;

UPDATE alembic_version SET version_num='0022' WHERE alembic_version.version_num = '0021';

-- Running upgrade 0022 -> 0023

CREATE TABLE price_changes (
    product_id UUID NOT NULL, 
    old_buy BIGINT NOT NULL, 
    new_buy BIGINT NOT NULL, 
    old_sell BIGINT NOT NULL, 
    new_sell BIGINT NOT NULL, 
    source VARCHAR(8) NOT NULL, 
    supplier_id UUID, 
    changed_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    id UUID NOT NULL, 
    deleted_at TIMESTAMP WITH TIME ZONE, 
    version INTEGER DEFAULT 1 NOT NULL, 
    device_id VARCHAR(64), 
    server_seq BIGINT DEFAULT nextval('sync_seq') NOT NULL, 
    shop_id UUID NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, 
    CONSTRAINT pk_price_changes PRIMARY KEY (id), 
    CONSTRAINT ck_price_changes_something_changed CHECK (old_buy <> new_buy OR old_sell <> new_sell), 
    CONSTRAINT ck_price_changes_prices_positive CHECK (old_buy >= 0 AND new_buy >= 0 AND old_sell >= 0 AND new_sell >= 0), 
    CONSTRAINT ck_price_changes_source_valid CHECK (source IN ('edit', 'restock', 'import')), 
    CONSTRAINT fk_price_changes_product_id_products FOREIGN KEY(product_id) REFERENCES products (id) ON DELETE CASCADE, 
    CONSTRAINT fk_price_changes_supplier_id_suppliers FOREIGN KEY(supplier_id) REFERENCES suppliers (id) ON DELETE SET NULL, 
    CONSTRAINT fk_price_changes_shop_id_shops FOREIGN KEY(shop_id) REFERENCES shops (id) ON DELETE CASCADE
);

CREATE INDEX ix_price_changes_shop_seq ON price_changes (shop_id, server_seq);

CREATE INDEX ix_price_changes_product ON price_changes (product_id, changed_at);

CREATE TRIGGER trg_price_changes_immutable BEFORE UPDATE ON price_changes FOR EACH ROW EXECUTE FUNCTION forbid_financial_update();

ALTER TABLE price_changes ENABLE ROW LEVEL SECURITY;

DO $$
        DECLARE r text;
        BEGIN
            FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
                    EXECUTE 'REVOKE ALL ON TABLE price_changes FROM ' || quote_ident(r);
                END IF;
            END LOOP;
        END $$;;

UPDATE alembic_version SET version_num='0023' WHERE alembic_version.version_num = '0022';

-- Running upgrade 0023 -> 0024

ALTER TABLE customers ADD COLUMN credit_limit BIGINT;

ALTER TABLE customers ADD CONSTRAINT ck_customers_credit_limit CHECK (credit_limit IS NULL OR credit_limit >= 0);

UPDATE alembic_version SET version_num='0024' WHERE alembic_version.version_num = '0023';

COMMIT;

