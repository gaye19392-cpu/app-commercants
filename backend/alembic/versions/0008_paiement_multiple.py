"""Paiement en plusieurs moyens sur une même vente (ex. espèces + Wave + crédit).

- Nouvelle valeur « mixed » pour sales.payment_method.
- Nouvelle table sale_payments : une ligne par part payée (espèces, Wave, Orange Money).
  La part à crédit reste une dette liée à la vente, comme avant.
- Comme les ventes : synchronisée, immuable, Row Level Security sans politique.

Les anciennes versions de l'application continuent de fonctionner : une vente à un seul
moyen de paiement s'enregistre exactement comme avant.

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-17 23:30:00

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0008"
down_revision: str | Sequence[str] | None = "0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD_METHODS = "payment_method IN ('cash', 'wave', 'orange_money', 'credit')"
NEW_METHODS = "payment_method IN ('cash', 'wave', 'orange_money', 'credit', 'mixed')"


def upgrade() -> None:
    op.drop_constraint(op.f("ck_sales_payment_method_valid"), "sales", type_="check")
    op.create_check_constraint(op.f("ck_sales_payment_method_valid"), "sales", NEW_METHODS)

    op.create_table(
        "sale_payments",
        sa.Column("sale_id", sa.UUID(), nullable=False),
        sa.Column("method", sa.String(length=16), nullable=False),
        sa.Column("amount", sa.BigInteger(), nullable=False),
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
        sa.CheckConstraint("amount > 0", name=op.f("ck_sale_payments_amount_positive")),
        sa.CheckConstraint(
            "method IN ('cash', 'wave', 'orange_money')", name=op.f("ck_sale_payments_method_valid")
        ),
        sa.ForeignKeyConstraint(
            ["sale_id"],
            ["sales.id"],
            name=op.f("fk_sale_payments_sale_id_sales"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["shop_id"],
            ["shops.id"],
            name=op.f("fk_sale_payments_shop_id_shops"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_sale_payments")),
    )
    op.create_index(op.f("ix_sale_payments_sale_id"), "sale_payments", ["sale_id"], unique=False)
    op.create_index(
        "ix_sale_payments_shop_seq", "sale_payments", ["shop_id", "server_seq"], unique=False
    )
    # Écriture financière : aucun UPDATE direct (voir 0003).
    op.execute(
        "CREATE TRIGGER trg_sale_payments_immutable BEFORE UPDATE ON sale_payments "
        "FOR EACH ROW EXECUTE FUNCTION forbid_financial_update()"
    )
    # L'application ne parle jamais directement à la base : RLS sans politique (voir 0003).
    op.execute("ALTER TABLE sale_payments ENABLE ROW LEVEL SECURITY")
    op.execute(
        """
        DO $$
        DECLARE r text;
        BEGIN
            FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
                    EXECUTE 'REVOKE ALL ON TABLE sale_payments FROM ' || quote_ident(r);
                END IF;
            END LOOP;
        END $$;
        """
    )


def downgrade() -> None:
    # On ne supprime jamais d'écritures financières : retour arrière impossible s'il existe
    # déjà des ventes en plusieurs moyens.
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM sales WHERE payment_method = 'mixed') THEN
                RAISE EXCEPTION 'Des ventes en plusieurs moyens existent : retour arrière refusé';
            END IF;
        END $$;
        """
    )
    op.execute("DROP TRIGGER IF EXISTS trg_sale_payments_immutable ON sale_payments")
    op.drop_index("ix_sale_payments_shop_seq", table_name="sale_payments")
    op.drop_index(op.f("ix_sale_payments_sale_id"), table_name="sale_payments")
    op.drop_table("sale_payments")
    op.drop_constraint(op.f("ck_sales_payment_method_valid"), "sales", type_="check")
    op.create_check_constraint(op.f("ck_sales_payment_method_valid"), "sales", OLD_METHODS)
