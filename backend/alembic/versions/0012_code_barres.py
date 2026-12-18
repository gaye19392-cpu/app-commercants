"""Lecteur de code-barres : le code imprimé sur l'emballage de chaque produit.

- products.barcode (32 caractères au plus, jamais une chaîne vide) et un index
  (shop_id, barcode) pour retrouver le produit au scan.
- Pas d'unicité : deux téléphones hors ligne pourraient donner le même code à deux
  produits ; l'application prévient au lieu de refuser la synchronisation.

Colonne facultative : les anciennes versions de l'application l'ignorent.

Revision ID: 0012
Revises: 0011
Create Date: 2026-12-18 09:40:00

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0012"
down_revision: str | Sequence[str] | None = "0011"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("products", sa.Column("barcode", sa.String(length=32), nullable=True))
    op.create_check_constraint(op.f("ck_products_barcode_not_empty"), "products", "barcode <> ''")
    op.create_index("ix_products_shop_barcode", "products", ["shop_id", "barcode"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_products_shop_barcode", table_name="products")
    op.drop_constraint(op.f("ck_products_barcode_not_empty"), "products", type_="check")
    op.drop_column("products", "barcode")
