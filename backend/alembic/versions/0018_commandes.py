"""Commandes en ligne depuis la page publique de la boutique.

- shops.accepts_orders : la boutique accepte les commandes (page publique visible).
- shop_orders : commande d'un client sans compte (nom, téléphone, livraison ou retrait),
  lignes aux prix figés par le serveur, statut new → ready → done (vente) ou cancelled.

Revision ID: 0018
Revises: 0017
Create Date: 2026-12-19 11:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0018"
down_revision: str | Sequence[str] | None = "0017"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "shops",
        sa.Column("accepts_orders", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.create_table(
        "shop_orders",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("shop_id", sa.UUID(), nullable=False),
        sa.Column("number", sa.Integer(), nullable=False),
        sa.Column("customer_name", sa.String(length=60), nullable=False),
        sa.Column("customer_phone", sa.String(length=16), nullable=False),
        sa.Column("delivery", sa.Boolean(), nullable=False),
        sa.Column("address", sa.String(length=160), nullable=True),
        sa.Column("note", sa.String(length=300), nullable=True),
        sa.Column("items", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("total", sa.BigInteger(), nullable=False),
        sa.Column("status", sa.String(length=10), server_default="new", nullable=False),
        sa.Column("sale_id", sa.UUID(), nullable=True),
        sa.Column("done_at", sa.DateTime(timezone=True), nullable=True),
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
            "status IN ('new', 'ready', 'done', 'cancelled')",
            name=op.f("ck_shop_orders_status_valid"),
        ),
        sa.CheckConstraint("total > 0", name=op.f("ck_shop_orders_total_positive")),
        sa.CheckConstraint(
            "NOT delivery OR address IS NOT NULL", name=op.f("ck_shop_orders_delivery_address")
        ),
        sa.ForeignKeyConstraint(
            ["shop_id"], ["shops.id"], name=op.f("fk_shop_orders_shop_id_shops"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_shop_orders")),
        sa.UniqueConstraint("shop_id", "number", name=op.f("uq_shop_orders_shop_id_number")),
    )
    op.create_index("ix_shop_orders_shop_status", "shop_orders", ["shop_id", "status"])
    # Comme les autres tables : rien n'est lisible par l'API publique de Supabase.
    op.execute("ALTER TABLE shop_orders ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_index("ix_shop_orders_shop_status", table_name="shop_orders")
    op.drop_table("shop_orders")
    op.drop_column("shops", "accepts_orders")
