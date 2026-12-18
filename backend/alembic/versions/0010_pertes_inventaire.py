"""Pertes et inventaire : chaque mouvement de stock garde son motif.

- Nouvelle table stock_movements : réassort, perte (cassé, périmé, volé, pris pour la maison,
  offert, autre), inventaire (stock compté à la main) et correction, avec la quantité, le
  stock connu avant et le prix d'achat du moment (valeur des pertes).
- À la réception, le serveur ajoute qty_delta au stock du produit (comme une ligne de vente
  le retire) : jamais écrasé par un autre téléphone.
- Comme les écritures financières : synchronisée, immuable, Row Level Security sans politique.

Les anciennes versions de l'application ignorent cette table et continuent d'envoyer
stock_delta sur le produit.

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-18 07:40:00

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0010"
down_revision: str | Sequence[str] | None = "0009"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "stock_movements",
        sa.Column("product_id", sa.UUID(), nullable=False),
        sa.Column("kind", sa.String(length=8), nullable=False),
        sa.Column("reason", sa.String(length=8), nullable=True),
        sa.Column("qty_delta", sa.Integer(), nullable=False),
        sa.Column("qty_before", sa.Integer(), nullable=True),
        sa.Column("unit_cost", sa.BigInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("moved_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("note", sa.String(length=200), nullable=True),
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
            "(kind = 'loss') = (reason IS NOT NULL)",
            name=op.f("ck_stock_movements_reason_only_for_loss"),
        ),
        sa.CheckConstraint(
            "kind <> 'loss' OR qty_delta < 0", name=op.f("ck_stock_movements_loss_negative")
        ),
        sa.CheckConstraint(
            "kind <> 'restock' OR qty_delta > 0", name=op.f("ck_stock_movements_restock_positive")
        ),
        sa.CheckConstraint(
            "kind IN ('restock', 'loss', 'count', 'adjust')",
            name=op.f("ck_stock_movements_kind_valid"),
        ),
        sa.CheckConstraint(
            "qty_delta <> 0 OR kind = 'count'", name=op.f("ck_stock_movements_qty_delta_not_zero")
        ),
        sa.CheckConstraint(
            "reason IN ('broken', 'expired', 'stolen', 'own_use', 'gift', 'other')",
            name=op.f("ck_stock_movements_reason_valid"),
        ),
        sa.CheckConstraint("unit_cost >= 0", name=op.f("ck_stock_movements_unit_cost_positive")),
        sa.ForeignKeyConstraint(
            ["product_id"],
            ["products.id"],
            name=op.f("fk_stock_movements_product_id_products"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["shop_id"],
            ["shops.id"],
            name=op.f("fk_stock_movements_shop_id_shops"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_stock_movements")),
    )
    op.create_index(
        "ix_stock_movements_product", "stock_movements", ["product_id", "moved_at"], unique=False
    )
    op.create_index(
        "ix_stock_movements_shop_moved_at", "stock_movements", ["shop_id", "moved_at"], unique=False
    )
    op.create_index(
        "ix_stock_movements_shop_seq", "stock_movements", ["shop_id", "server_seq"], unique=False
    )
    # Écriture comptable : aucun UPDATE direct (voir 0003).
    op.execute(
        "CREATE TRIGGER trg_stock_movements_immutable BEFORE UPDATE ON stock_movements "
        "FOR EACH ROW EXECUTE FUNCTION forbid_financial_update()"
    )
    # L'application ne parle jamais directement à la base : RLS sans politique (voir 0003).
    op.execute("ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY")
    op.execute(
        """
        DO $$
        DECLARE r text;
        BEGIN
            FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
                    EXECUTE 'REVOKE ALL ON TABLE stock_movements FROM ' || quote_ident(r);
                END IF;
            END LOOP;
        END $$;
        """
    )


def downgrade() -> None:
    # On ne supprime jamais l'historique du stock : retour arrière impossible s'il existe
    # déjà des mouvements.
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM stock_movements) THEN
                RAISE EXCEPTION 'Des mouvements de stock existent : retour arrière refusé';
            END IF;
        END $$;
        """
    )
    op.execute("DROP TRIGGER IF EXISTS trg_stock_movements_immutable ON stock_movements")
    op.drop_index("ix_stock_movements_shop_seq", table_name="stock_movements")
    op.drop_index("ix_stock_movements_shop_moved_at", table_name="stock_movements")
    op.drop_index("ix_stock_movements_product", table_name="stock_movements")
    op.drop_table("stock_movements")
