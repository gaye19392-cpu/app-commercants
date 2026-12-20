"""Prix d'achat qui changent : historique des prix des produits.

- Nouvelle table price_changes : ancien et nouveau prix d'achat et de vente, origine
  (fiche, arrivage, import Excel) et fournisseur de l'arrivage. Le téléphone montre
  l'évolution des prix et prévient quand la marge baisse.
- Immuable (comme les mouvements de stock) ; Row Level Security sans politique.

Revision ID: 0023
Revises: 0022
Create Date: 2026-12-21 15:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0023"
down_revision: str | Sequence[str] | None = "0022"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "price_changes",
        sa.Column("product_id", sa.UUID(), nullable=False),
        sa.Column("old_buy", sa.BigInteger(), nullable=False),
        sa.Column("new_buy", sa.BigInteger(), nullable=False),
        sa.Column("old_sell", sa.BigInteger(), nullable=False),
        sa.Column("new_sell", sa.BigInteger(), nullable=False),
        sa.Column("source", sa.String(length=8), nullable=False),
        sa.Column("supplier_id", sa.UUID(), nullable=True),
        sa.Column("changed_at", sa.DateTime(timezone=True), nullable=False),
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
            "old_buy <> new_buy OR old_sell <> new_sell",
            name=op.f("ck_price_changes_something_changed"),
        ),
        sa.CheckConstraint(
            "old_buy >= 0 AND new_buy >= 0 AND old_sell >= 0 AND new_sell >= 0",
            name=op.f("ck_price_changes_prices_positive"),
        ),
        sa.CheckConstraint(
            "source IN ('edit', 'restock', 'import')",
            name=op.f("ck_price_changes_source_valid"),
        ),
        sa.ForeignKeyConstraint(
            ["product_id"],
            ["products.id"],
            name=op.f("fk_price_changes_product_id_products"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["supplier_id"],
            ["suppliers.id"],
            name=op.f("fk_price_changes_supplier_id_suppliers"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["shop_id"],
            ["shops.id"],
            name=op.f("fk_price_changes_shop_id_shops"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_price_changes")),
    )
    op.create_index(
        "ix_price_changes_shop_seq", "price_changes", ["shop_id", "server_seq"], unique=False
    )
    op.create_index(
        "ix_price_changes_product", "price_changes", ["product_id", "changed_at"], unique=False
    )
    # Historique : aucun UPDATE direct (voir 0003).
    op.execute(
        "CREATE TRIGGER trg_price_changes_immutable BEFORE UPDATE ON price_changes "
        "FOR EACH ROW EXECUTE FUNCTION forbid_financial_update()"
    )
    op.execute("ALTER TABLE price_changes ENABLE ROW LEVEL SECURITY")
    op.execute(
        """
        DO $$
        DECLARE r text;
        BEGIN
            FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
                    EXECUTE 'REVOKE ALL ON TABLE price_changes FROM ' || quote_ident(r);
                END IF;
            END LOOP;
        END $$;
        """
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS trg_price_changes_immutable ON price_changes")
    op.drop_index("ix_price_changes_product", table_name="price_changes")
    op.drop_index("ix_price_changes_shop_seq", table_name="price_changes")
    op.drop_table("price_changes")
