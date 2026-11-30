BEGIN;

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

COMMIT;

