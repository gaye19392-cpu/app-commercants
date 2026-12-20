"""Plafond de crédit par client.

- customers.credit_limit (F CFA, vide : pas de plafond) : le téléphone prévient avant une
  vente à crédit qui ferait dépasser ce montant au client. Réglé par le patron ou le
  gérant ; ignoré quand un vendeur l'envoie.

Revision ID: 0024
Revises: 0023
Create Date: 2026-12-20 12:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0024"
down_revision: str | Sequence[str] | None = "0023"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("customers", sa.Column("credit_limit", sa.BigInteger(), nullable=True))
    op.create_check_constraint(
        "credit_limit", "customers", "credit_limit IS NULL OR credit_limit >= 0"
    )


def downgrade() -> None:
    op.drop_constraint("credit_limit", "customers", type_="check")
    op.drop_column("customers", "credit_limit")
