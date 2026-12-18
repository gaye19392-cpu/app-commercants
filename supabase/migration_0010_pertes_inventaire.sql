BEGIN;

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

COMMIT;

