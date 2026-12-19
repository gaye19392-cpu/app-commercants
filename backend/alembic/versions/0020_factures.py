"""Devis et factures.

- Nouvelle table invoices : devis (quote) ou facture (invoice), lignes en JSON, remise,
  date d'émission et échéance (validité du devis, date limite de paiement de la facture).
  Modifiable tant qu'il est « open » ; quand le client accepte, le téléphone enregistre la
  vente (payée ou à crédit) et garde le lien sale_id (status « done »).
- Patron et gérant seulement : le vendeur ne reçoit pas cette table.
- Row Level Security sans politique, comme partout.

Revision ID: 0020
Revises: 0019
Create Date: 2026-12-19 17:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0020"
down_revision: str | Sequence[str] | None = "0019"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "invoices",
        sa.Column("kind", sa.String(length=8), nullable=False),
        sa.Column("number", sa.String(length=24), nullable=False),
        sa.Column("customer_id", sa.UUID(), nullable=True),
        sa.Column("customer_name", sa.String(length=80), nullable=False),
        sa.Column("customer_phone", sa.String(length=16), nullable=True),
        sa.Column("items", sa.Text(), nullable=False),
        sa.Column("discount", sa.BigInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("total", sa.BigInteger(), nullable=False),
        sa.Column("issued_on", sa.Date(), nullable=False),
        sa.Column("due_on", sa.Date(), nullable=True),
        sa.Column("note", sa.String(length=300), nullable=True),
        sa.Column("status", sa.String(length=10), server_default=sa.text("'open'"), nullable=False),
        sa.Column("sale_id", sa.UUID(), nullable=True),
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
        sa.CheckConstraint("kind IN ('quote', 'invoice')", name=op.f("ck_invoices_kind_valid")),
        sa.CheckConstraint(
            "status IN ('open', 'done', 'cancelled')", name=op.f("ck_invoices_status_valid")
        ),
        sa.CheckConstraint(
            "total >= 0 AND discount >= 0", name=op.f("ck_invoices_amounts_positive")
        ),
        sa.CheckConstraint(
            "due_on IS NULL OR due_on >= issued_on", name=op.f("ck_invoices_due_after_issue")
        ),
        sa.CheckConstraint("length(items) <= 20000", name=op.f("ck_invoices_items_size")),
        sa.ForeignKeyConstraint(
            ["customer_id"],
            ["customers.id"],
            name=op.f("fk_invoices_customer_id_customers"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["sale_id"], ["sales.id"], name=op.f("fk_invoices_sale_id_sales"), ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["shop_id"], ["shops.id"], name=op.f("fk_invoices_shop_id_shops"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_invoices")),
    )
    op.create_index("ix_invoices_shop_seq", "invoices", ["shop_id", "server_seq"], unique=False)
    op.create_index(
        "ix_invoices_shop_number", "invoices", ["shop_id", "kind", "number"], unique=False
    )
    # Modifiable : nouveau server_seq à chaque modification (voir 0003).
    op.execute(
        "CREATE TRIGGER trg_invoices_sync_seq BEFORE UPDATE ON invoices "
        "FOR EACH ROW EXECUTE FUNCTION bump_sync_seq()"
    )
    # L'application ne parle jamais directement à la base : RLS sans politique (voir 0003).
    op.execute("ALTER TABLE invoices ENABLE ROW LEVEL SECURITY")
    op.execute(
        """
        DO $$
        DECLARE r text;
        BEGIN
            FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
                    EXECUTE 'REVOKE ALL ON TABLE invoices FROM ' || quote_ident(r);
                END IF;
            END LOOP;
        END $$;
        """
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS trg_invoices_sync_seq ON invoices")
    op.drop_index("ix_invoices_shop_number", table_name="invoices")
    op.drop_index("ix_invoices_shop_seq", table_name="invoices")
    op.drop_table("invoices")
