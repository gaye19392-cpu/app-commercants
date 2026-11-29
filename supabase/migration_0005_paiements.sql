BEGIN;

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

COMMIT;

