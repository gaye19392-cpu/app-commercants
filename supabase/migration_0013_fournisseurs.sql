BEGIN;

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

COMMIT;

