"""Carte de fidélité des clients.

- shops.loyalty_every / loyalty_reward : après N achats, le client a droit à une remise
  en F (les deux ou aucun ; aucun = pas de carte de fidélité).
- shops.loyalty_min_amount : achat minimum (F) pour gagner un tampon.
- sales.loyalty_reward : la remise de la vente est la récompense de fidélité (le vendeur
  peut l'accorder, dans la limite prévue par le patron).

Les tampons ne sont pas stockés : ils se comptent à partir des ventes du client.

Revision ID: 0017
Revises: 0016
Create Date: 2026-12-19 10:20:00

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0017"
down_revision: str | Sequence[str] | None = "0016"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("shops", sa.Column("loyalty_every", sa.Integer(), nullable=True))
    op.add_column("shops", sa.Column("loyalty_reward", sa.BigInteger(), nullable=True))
    op.add_column(
        "shops",
        sa.Column(
            "loyalty_min_amount", sa.BigInteger(), server_default=sa.text("0"), nullable=False
        ),
    )
    op.create_check_constraint(
        op.f("ck_shops_loyalty_pair"),
        "shops",
        "(loyalty_every IS NULL) = (loyalty_reward IS NULL)",
    )
    op.create_check_constraint(
        op.f("ck_shops_loyalty_valid"),
        "shops",
        "loyalty_every IS NULL OR (loyalty_every BETWEEN 2 AND 100 AND loyalty_reward > 0)",
    )
    op.create_check_constraint(
        op.f("ck_shops_loyalty_min_positive"), "shops", "loyalty_min_amount >= 0"
    )
    op.add_column(
        "sales",
        sa.Column("loyalty_reward", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )


def downgrade() -> None:
    op.drop_column("sales", "loyalty_reward")
    op.drop_constraint(op.f("ck_shops_loyalty_min_positive"), "shops", type_="check")
    op.drop_constraint(op.f("ck_shops_loyalty_valid"), "shops", type_="check")
    op.drop_constraint(op.f("ck_shops_loyalty_pair"), "shops", type_="check")
    op.drop_column("shops", "loyalty_min_amount")
    op.drop_column("shops", "loyalty_reward")
    op.drop_column("shops", "loyalty_every")
