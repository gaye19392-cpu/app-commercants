"""Extensions PostgreSQL et séquence de synchronisation.

Revision ID: 0001
Revises:
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Sur Supabase, PostGIS s'installe dans le schéma « extensions » (déjà dans le search_path).
    op.execute(
        "DO $$ BEGIN "
        "IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'extensions') THEN "
        "CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions; "
        "ELSE CREATE EXTENSION IF NOT EXISTS postgis; END IF; END $$;"
    )
    # Séquence globale : chaque écriture sur une table synchronisée reçoit un numéro croissant.
    op.execute("CREATE SEQUENCE IF NOT EXISTS sync_seq AS BIGINT")
    # Trigger générique : à chaque UPDATE, nouveau numéro de séquence + updated_at.
    op.execute(
        """
        CREATE OR REPLACE FUNCTION bump_sync_seq() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
            NEW.server_seq := nextval('sync_seq');
            NEW.updated_at := now();
            RETURN NEW;
        END;
        $$;
        """
    )
    # Garde-fou : les écritures financières ne se modifient jamais (corrections = annulations).
    op.execute(
        """
        CREATE OR REPLACE FUNCTION forbid_financial_update() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
            RAISE EXCEPTION USING
                MESSAGE = 'Écriture financière immuable (' || TG_TABLE_NAME
                    || ') : créer une écriture d''annulation',
                ERRCODE = 'check_violation';
        END;
        $$;
        """
    )


def downgrade() -> None:
    op.execute("DROP FUNCTION IF EXISTS forbid_financial_update()")
    op.execute("DROP FUNCTION IF EXISTS bump_sync_seq()")
    op.execute("DROP SEQUENCE IF EXISTS sync_seq")
