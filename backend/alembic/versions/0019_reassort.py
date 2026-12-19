"""Fournisseur habituel d'un produit (liste de réassort).

- products.supplier_id : fournisseur chez qui le produit est racheté. Masqué aux vendeurs.

Revision ID: 0019
Revises: 0018
Create Date: 2026-12-19 15:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0019"
down_revision: str | Sequence[str] | None = "0018"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("products", sa.Column("supplier_id", postgresql.UUID(as_uuid=True)))
    op.create_foreign_key(
        op.f("fk_products_supplier_id_suppliers"),
        "products",
        "suppliers",
        ["supplier_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint(op.f("fk_products_supplier_id_suppliers"), "products", type_="foreignkey")
    op.drop_column("products", "supplier_id")
