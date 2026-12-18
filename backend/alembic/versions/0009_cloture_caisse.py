"""Clôture de caisse : comptage de l'argent liquide en fin de journée.

- Nouvelle table cash_closings : fond de caisse, entrées et sorties en espèces depuis la
  clôture précédente, montant attendu, montant compté, argent retiré, note.
- Recompter crée une nouvelle clôture qui remplace l'ancienne (replaces_id).
- Comme les autres écritures financières : synchronisée, immuable, Row Level Security
  sans politique.

Les anciennes versions de l'application ignorent cette table.

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-18 07:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0009"
down_revision: str | Sequence[str] | None = "0008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "cash_closings",
        sa.Column("period_start", sa.DateTime(timezone=True), nullable=False),
        sa.Column("closed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("opening_cash", sa.BigInteger(), nullable=False),
        sa.Column("cash_in", sa.BigInteger(), nullable=False),
        sa.Column("cash_out", sa.BigInteger(), nullable=False),
        sa.Column("expected_cash", sa.BigInteger(), nullable=False),
        sa.Column("counted_cash", sa.BigInteger(), nullable=False),
        sa.Column("withdrawn", sa.BigInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("note", sa.String(length=200), nullable=True),
        sa.Column("replaces_id", sa.UUID(), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("version", sa.Integer(), server_default=sa.text("1"), nullable=False),
        sa.Column("device_id", sa.String(length=64), nullable=True),
        sa.Column(
            "server_seq",
            sa.BigInteger(),
            server_default=sa.text("nextval('sync_seq')"),
            nullable=False,
        ),
        sa.Column("shop_id", sa.UUID(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "expected_cash = opening_cash + cash_in - cash_out",
            name=op.f("ck_cash_closings_expected_valid"),
        ),
        sa.CheckConstraint(
            "opening_cash >= 0 AND cash_in >= 0 AND cash_out >= 0 AND counted_cash >= 0",
            name=op.f("ck_cash_closings_amounts_positive"),
        ),
        sa.CheckConstraint("period_start <= closed_at", name=op.f("ck_cash_closings_period_valid")),
        sa.CheckConstraint(
            "withdrawn >= 0 AND withdrawn <= counted_cash",
            name=op.f("ck_cash_closings_withdrawn_valid"),
        ),
        sa.ForeignKeyConstraint(
            ["replaces_id"],
            ["cash_closings.id"],
            name=op.f("fk_cash_closings_replaces_id_cash_closings"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["shop_id"],
            ["shops.id"],
            name=op.f("fk_cash_closings_shop_id_shops"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_cash_closings")),
        sa.UniqueConstraint("replaces_id", name=op.f("uq_cash_closings_replaces_id")),
    )
    op.create_index(
        "ix_cash_closings_shop_closed_at", "cash_closings", ["shop_id", "closed_at"], unique=False
    )
    op.create_index(
        "ix_cash_closings_shop_seq", "cash_closings", ["shop_id", "server_seq"], unique=False
    )
    # Écriture financière : aucun UPDATE direct (voir 0003).
    op.execute(
        "CREATE TRIGGER trg_cash_closings_immutable BEFORE UPDATE ON cash_closings "
        "FOR EACH ROW EXECUTE FUNCTION forbid_financial_update()"
    )
    # L'application ne parle jamais directement à la base : RLS sans politique (voir 0003).
    op.execute("ALTER TABLE cash_closings ENABLE ROW LEVEL SECURITY")
    op.execute(
        """
        DO $$
        DECLARE r text;
        BEGIN
            FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
                    EXECUTE 'REVOKE ALL ON TABLE cash_closings FROM ' || quote_ident(r);
                END IF;
            END LOOP;
        END $$;
        """
    )


def downgrade() -> None:
    # On ne supprime jamais d'écritures financières : retour arrière impossible s'il existe
    # déjà des clôtures de caisse.
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM cash_closings) THEN
                RAISE EXCEPTION 'Des clôtures de caisse existent : retour arrière refusé';
            END IF;
        END $$;
        """
    )
    op.execute("DROP TRIGGER IF EXISTS trg_cash_closings_immutable ON cash_closings")
    op.drop_index("ix_cash_closings_shop_seq", table_name="cash_closings")
    op.drop_index("ix_cash_closings_shop_closed_at", table_name="cash_closings")
    op.drop_table("cash_closings")
