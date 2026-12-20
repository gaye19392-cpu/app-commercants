"""Dates de péremption : lots de produits.

- Nouvelle table product_lots : quantité reçue et date de péremption d'un lot. Le téléphone
  attribue le stock restant aux lots qui périment le plus tard et prévient 7 jours avant.
- Row Level Security sans politique, comme partout.

Revision ID: 0022
Revises: 0021
Create Date: 2026-12-21 09:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0022"
down_revision: str | Sequence[str] | None = "0021"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "product_lots",
        sa.Column("product_id", sa.UUID(), nullable=False),
        sa.Column("qty", sa.Integer(), nullable=False),
        sa.Column("expires_on", sa.Date(), nullable=False),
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
        sa.CheckConstraint("qty > 0 AND qty <= 1000000", name=op.f("ck_product_lots_qty_range")),
        sa.ForeignKeyConstraint(
            ["product_id"],
            ["products.id"],
            name=op.f("fk_product_lots_product_id_products"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["shop_id"],
            ["shops.id"],
            name=op.f("fk_product_lots_shop_id_shops"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_product_lots")),
    )
    op.create_index(
        "ix_product_lots_shop_seq", "product_lots", ["shop_id", "server_seq"], unique=False
    )
    op.create_index(
        "ix_product_lots_product", "product_lots", ["product_id", "expires_on"], unique=False
    )
    # Modifiable (date corrigée, lot retiré) : nouveau server_seq à chaque modification.
    op.execute(
        "CREATE TRIGGER trg_product_lots_sync_seq BEFORE UPDATE ON product_lots "
        "FOR EACH ROW EXECUTE FUNCTION bump_sync_seq()"
    )
    op.execute("ALTER TABLE product_lots ENABLE ROW LEVEL SECURITY")
    op.execute(
        """
        DO $$
        DECLARE r text;
        BEGIN
            FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
                    EXECUTE 'REVOKE ALL ON TABLE product_lots FROM ' || quote_ident(r);
                END IF;
            END LOOP;
        END $$;
        """
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS trg_product_lots_sync_seq ON product_lots")
    op.drop_index("ix_product_lots_product", table_name="product_lots")
    op.drop_index("ix_product_lots_shop_seq", table_name="product_lots")
    op.drop_table("product_lots")
