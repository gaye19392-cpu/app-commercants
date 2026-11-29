BEGIN;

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

COMMIT;

