BEGIN;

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

COMMIT;

