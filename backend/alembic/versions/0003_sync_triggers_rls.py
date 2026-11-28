"""Triggers de synchronisation, immuabilité des écritures financières, Row Level Security.

Revision ID: 0003
Revises: 0002
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Tables synchronisées modifiables : nouveau server_seq à chaque UPDATE.
MUTABLE_SYNCED = [
    "products",
    "customers",
    "debts",
    "reminders",
    "receipts",
    "tontines",
    "tontine_members",
    "contributions",
    "goals",
]
# Écritures financières : aucun UPDATE (sauf mise à NULL d'une clé étrangère par cascade).
IMMUTABLE_SYNCED = ["sales", "sale_items", "expenses", "payments"]

# Toutes les tables de l'application (RLS activée partout).
ALL_TABLES = [
    "users",
    "shops",
    "devices",
    "subscriptions",
    "notifications",
    "audit_log",
    "sync_batches",
    *MUTABLE_SYNCED,
    *IMMUTABLE_SYNCED,
    "trust_scores",
    "group_orders",
    "group_order_participants",
    "trainings",
    "training_progress",
    "badges",
    "shop_badges",
    "alembic_version",
]


def upgrade() -> None:
    # Les cascades ON DELETE SET NULL (ex. suppression d'un client) déclenchent un UPDATE
    # interne : on l'autorise (pg_trigger_depth() > 1), on refuse tout UPDATE direct.
    op.execute(
        """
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
        $$;
        """
    )
    for table in MUTABLE_SYNCED:
        op.execute(
            f"CREATE TRIGGER trg_{table}_sync_seq BEFORE UPDATE ON {table} "
            "FOR EACH ROW EXECUTE FUNCTION bump_sync_seq()"
        )
    for table in IMMUTABLE_SYNCED:
        op.execute(
            f"CREATE TRIGGER trg_{table}_immutable BEFORE UPDATE ON {table} "
            "FOR EACH ROW EXECUTE FUNCTION forbid_financial_update()"
        )
    # updated_at automatique pour users et shops.
    op.execute(
        """
        CREATE OR REPLACE FUNCTION touch_updated_at() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN NEW.updated_at := now(); RETURN NEW; END;
        $$;
        """
    )
    for table in ("users", "shops", "devices", "subscriptions"):
        op.execute(
            f"CREATE TRIGGER trg_{table}_updated_at BEFORE UPDATE ON {table} "
            "FOR EACH ROW EXECUTE FUNCTION touch_updated_at()"
        )

    # Row Level Security : activée partout, AUCUNE politique pour anon/authenticated.
    # L'application mobile ne parle jamais directement à la base : tout passe par FastAPI,
    # qui se connecte avec le rôle propriétaire des tables.
    for table in ALL_TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
    op.execute(
        """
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
        END $$;
        """
    )


def downgrade() -> None:
    for table in ALL_TABLES:
        op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")
    for table in ("users", "shops", "devices", "subscriptions"):
        op.execute(f"DROP TRIGGER IF EXISTS trg_{table}_updated_at ON {table}")
    op.execute("DROP FUNCTION IF EXISTS touch_updated_at()")
    for table in IMMUTABLE_SYNCED:
        op.execute(f"DROP TRIGGER IF EXISTS trg_{table}_immutable ON {table}")
    for table in MUTABLE_SYNCED:
        op.execute(f"DROP TRIGGER IF EXISTS trg_{table}_sync_seq ON {table}")
