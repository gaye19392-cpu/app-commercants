BEGIN;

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

COMMIT;

