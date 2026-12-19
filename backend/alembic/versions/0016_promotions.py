"""Promotions et remises.

- products.promo_price (F CFA) : prix promo appliqué à la vente, jusqu'au promo_until
  inclus (heure de Dakar) ou sans fin si promo_until est vide.
- sales.discount (F CFA) : remise accordée sur la vente ; total = articles − remise.
- sale_items.original_price : prix normal quand une promotion a baissé unit_price, pour
  l'afficher barré sur le reçu et compter les remises dans les rapports.

Colonnes facultatives ou avec valeur par défaut : les anciennes versions de
l'application les ignorent.

Revision ID: 0016
Revises: 0015
Create Date: 2026-12-19 09:10:00

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0016"
down_revision: str | Sequence[str] | None = "0015"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("products", sa.Column("promo_price", sa.BigInteger(), nullable=True))
    op.add_column("products", sa.Column("promo_until", sa.Date(), nullable=True))
    op.create_check_constraint(
        op.f("ck_products_promo_valid"), "products", "promo_price IS NULL OR promo_price >= 0"
    )
    op.create_check_constraint(
        op.f("ck_products_promo_until_price"),
        "products",
        "promo_until IS NULL OR promo_price IS NOT NULL",
    )
    op.add_column(
        "sales",
        sa.Column("discount", sa.BigInteger(), server_default=sa.text("0"), nullable=False),
    )
    op.create_check_constraint(op.f("ck_sales_discount_positive"), "sales", "discount >= 0")
    op.add_column("sale_items", sa.Column("original_price", sa.BigInteger(), nullable=True))
    op.create_check_constraint(
        op.f("ck_sale_items_original_price_positive"),
        "sale_items",
        "original_price IS NULL OR original_price >= 0",
    )


def downgrade() -> None:
    op.drop_constraint(op.f("ck_sale_items_original_price_positive"), "sale_items", type_="check")
    op.drop_column("sale_items", "original_price")
    op.drop_constraint(op.f("ck_sales_discount_positive"), "sales", type_="check")
    op.drop_column("sales", "discount")
    op.drop_constraint(op.f("ck_products_promo_until_price"), "products", type_="check")
    op.drop_constraint(op.f("ck_products_promo_valid"), "products", type_="check")
    op.drop_column("products", "promo_until")
    op.drop_column("products", "promo_price")
