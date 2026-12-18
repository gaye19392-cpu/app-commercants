"""Prix de gros : un second prix unitaire appliqué dès une quantité minimum.

- products.wholesale_price (F CFA) et products.wholesale_min_qty (au moins 2) : les deux
  ou aucun. Ils restent vides pour les produits sans prix de gros.
- Le prix appliqué est enregistré sur chaque ligne de vente (unit_price) : les ventes
  passées ne changent pas si le prix de gros change.

Colonnes facultatives : les anciennes versions de l'application les ignorent.

Revision ID: 0011
Revises: 0010
Create Date: 2026-12-18 08:52:19

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0011"
down_revision: str | Sequence[str] | None = "0010"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("products", sa.Column("wholesale_price", sa.BigInteger(), nullable=True))
    op.add_column("products", sa.Column("wholesale_min_qty", sa.Integer(), nullable=True))
    op.create_check_constraint(
        op.f("ck_products_wholesale_pair"),
        "products",
        "(wholesale_price IS NULL) = (wholesale_min_qty IS NULL)",
    )
    op.create_check_constraint(
        op.f("ck_products_wholesale_valid"),
        "products",
        "wholesale_price IS NULL OR (wholesale_price >= 0 AND wholesale_min_qty >= 2)",
    )


def downgrade() -> None:
    op.drop_constraint(op.f("ck_products_wholesale_valid"), "products", type_="check")
    op.drop_constraint(op.f("ck_products_wholesale_pair"), "products", type_="check")
    op.drop_column("products", "wholesale_min_qty")
    op.drop_column("products", "wholesale_price")
