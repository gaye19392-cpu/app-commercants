"""Plafond de crédit des employés : au-dessus, le patron est prévenu (ou le crédit bloqué).

- shops.credit_limit : montant en F, NULL = pas de plafond.
- shops.credit_limit_block : bloquer sur le téléphone de l'employé au lieu de seulement prévenir.

Les anciennes versions de l'application ignorent ces colonnes.

Revision ID: 0015
Revises: 0014
Create Date: 2026-12-19 18:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0015"
down_revision: str | Sequence[str] | None = "0014"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("shops", sa.Column("credit_limit", sa.BigInteger(), nullable=True))
    op.add_column(
        "shops",
        sa.Column(
            "credit_limit_block", sa.Boolean(), server_default=sa.text("false"), nullable=False
        ),
    )


def downgrade() -> None:
    op.drop_column("shops", "credit_limit_block")
    op.drop_column("shops", "credit_limit")
