BEGIN;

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

COMMIT;

