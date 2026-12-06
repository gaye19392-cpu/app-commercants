"""Profil de la boutique (adresse, e-mail, NINEA, RCCM, logo) et caisse des dépenses.

Retour des testeurs : en-tête complet sur les reçus et rapports imprimés, et journal de
caisse exact (une dépense sort des espèces, de Wave ou d'Orange Money). Colonnes facultatives :
les anciennes versions de l'application continuent de fonctionner.

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-06 11:30:00

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0007"
down_revision: str | Sequence[str] | None = "0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("shops", sa.Column("address", sa.String(length=160), nullable=True))
    op.add_column("shops", sa.Column("email", sa.String(length=120), nullable=True))
    op.add_column("shops", sa.Column("ninea", sa.String(length=20), nullable=True))
    op.add_column("shops", sa.Column("rccm", sa.String(length=40), nullable=True))
    op.add_column("shops", sa.Column("logo", sa.Text(), nullable=True))
    op.add_column("expenses", sa.Column("method", sa.String(length=16), nullable=True))
    op.create_check_constraint(
        op.f("ck_expenses_method_valid"),
        "expenses",
        "method IN ('cash', 'wave', 'orange_money')",
    )


def downgrade() -> None:
    op.drop_constraint(op.f("ck_expenses_method_valid"), "expenses", type_="check")
    op.drop_column("expenses", "method")
    for column in ("logo", "rccm", "ninea", "email", "address"):
        op.drop_column("shops", column)
