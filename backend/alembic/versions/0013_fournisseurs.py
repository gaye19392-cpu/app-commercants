"""Fournisseurs : chez qui le commerçant achète, et ce qu'il leur doit.

- Nouvelle table suppliers (nom, téléphone, notes) : modifiable, synchronisée comme les
  clients.
- Nouvelle table supplier_purchases : achats reçus d'un fournisseur. Immuable, annulation
  par une écriture inverse (reverses_id), comme les autres écritures financières.
- expenses.supplier_id : un paiement à un fournisseur est une dépense « marchandise » du
  commerce liée au fournisseur. Elle sort de la caisse et compte dans le bénéfice comme
  avant ; ce qu'on doit = achats − paiements.
- Row Level Security sans politique, comme partout.

Les anciennes versions de l'application ignorent ces tables et cette colonne.

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-18 16:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0013"
down_revision: str | Sequence[str] | None = "0012"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _sync_columns() -> list[sa.Column]:
    return [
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
    ]


def _lock_down(table: str) -> None:
    # table : nom fixe écrit dans ce fichier, jamais une donnée reçue.
    # L'application ne parle jamais directement à la base : RLS sans politique (voir 0003).
    op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
    op.execute(
        f"""
        DO $$
        DECLARE r text;
        BEGIN
            FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
                    EXECUTE 'REVOKE ALL ON TABLE {table} FROM ' || quote_ident(r);
                END IF;
            END LOOP;
        END $$;
        """  # noqa: S608
    )


def upgrade() -> None:
    op.create_table(
        "suppliers",
        sa.Column("name", sa.String(length=80), nullable=False),
        sa.Column("phone", sa.String(length=16), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        *_sync_columns(),
        sa.ForeignKeyConstraint(
            ["shop_id"], ["shops.id"], name=op.f("fk_suppliers_shop_id_shops"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_suppliers")),
    )
    op.create_index("ix_suppliers_shop_seq", "suppliers", ["shop_id", "server_seq"], unique=False)
    # Modifiable : nouveau server_seq à chaque modification (voir 0003).
    op.execute(
        "CREATE TRIGGER trg_suppliers_sync_seq BEFORE UPDATE ON suppliers "
        "FOR EACH ROW EXECUTE FUNCTION bump_sync_seq()"
    )
    _lock_down("suppliers")

    op.create_table(
        "supplier_purchases",
        sa.Column("supplier_id", sa.UUID(), nullable=False),
        sa.Column("amount", sa.BigInteger(), nullable=False),
        sa.Column("purchased_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("note", sa.String(length=200), nullable=True),
        sa.Column("reverses_id", sa.UUID(), nullable=True),
        *_sync_columns(),
        sa.CheckConstraint("amount > 0", name=op.f("ck_supplier_purchases_amount_positive")),
        sa.ForeignKeyConstraint(
            ["reverses_id"],
            ["supplier_purchases.id"],
            name=op.f("fk_supplier_purchases_reverses_id_supplier_purchases"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["shop_id"],
            ["shops.id"],
            name=op.f("fk_supplier_purchases_shop_id_shops"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["supplier_id"],
            ["suppliers.id"],
            name=op.f("fk_supplier_purchases_supplier_id_suppliers"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_supplier_purchases")),
        sa.UniqueConstraint("reverses_id", name=op.f("uq_supplier_purchases_reverses_id")),
    )
    op.create_index(
        "ix_supplier_purchases_shop_seq",
        "supplier_purchases",
        ["shop_id", "server_seq"],
        unique=False,
    )
    op.create_index(
        "ix_supplier_purchases_supplier",
        "supplier_purchases",
        ["supplier_id", "purchased_at"],
        unique=False,
    )
    # Écriture financière : aucun UPDATE direct (voir 0003).
    op.execute(
        "CREATE TRIGGER trg_supplier_purchases_immutable BEFORE UPDATE ON supplier_purchases "
        "FOR EACH ROW EXECUTE FUNCTION forbid_financial_update()"
    )
    _lock_down("supplier_purchases")

    op.add_column("expenses", sa.Column("supplier_id", sa.UUID(), nullable=True))
    op.create_foreign_key(
        op.f("fk_expenses_supplier_id_suppliers"),
        "expenses",
        "suppliers",
        ["supplier_id"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.create_check_constraint(
        op.f("ck_expenses_supplier_goods"),
        "expenses",
        "supplier_id IS NULL OR (category = 'goods' AND wallet = 'business')",
    )
    op.create_index("ix_expenses_supplier", "expenses", ["supplier_id"], unique=False)


def downgrade() -> None:
    # On ne supprime jamais d'écritures financières : retour arrière impossible s'il existe
    # déjà des achats ou des paiements de fournisseurs.
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM supplier_purchases)
                OR EXISTS (SELECT 1 FROM expenses WHERE supplier_id IS NOT NULL) THEN
                RAISE EXCEPTION 'Des achats fournisseurs existent : retour arrière refusé';
            END IF;
        END $$;
        """
    )
    op.drop_index("ix_expenses_supplier", table_name="expenses")
    op.drop_constraint(op.f("ck_expenses_supplier_goods"), "expenses", type_="check")
    op.drop_constraint(op.f("fk_expenses_supplier_id_suppliers"), "expenses", type_="foreignkey")
    op.drop_column("expenses", "supplier_id")
    op.execute("DROP TRIGGER IF EXISTS trg_supplier_purchases_immutable ON supplier_purchases")
    op.drop_index("ix_supplier_purchases_supplier", table_name="supplier_purchases")
    op.drop_index("ix_supplier_purchases_shop_seq", table_name="supplier_purchases")
    op.drop_table("supplier_purchases")
    op.execute("DROP TRIGGER IF EXISTS trg_suppliers_sync_seq ON suppliers")
    op.drop_index("ix_suppliers_shop_seq", table_name="suppliers")
    op.drop_table("suppliers")
