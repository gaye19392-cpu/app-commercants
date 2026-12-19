"""Employés et rôles : le patron invite un employé avec un code, l'employé a son propre compte.

- shop_members : un employé d'une boutique (gérant ou vendeur). Le propriétaire n'y figure
  pas (shops.owner_id).
- shop_invites : code court à usage unique, valable 7 jours.
- sales.created_by : qui a fait la vente (rempli par le serveur, jamais par le téléphone).
- Row Level Security sans politique, comme partout.

Les anciennes versions de l'application ignorent ces tables et cette colonne.

Revision ID: 0014
Revises: 0013
Create Date: 2026-12-18 20:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0014"
down_revision: str | Sequence[str] | None = "0013"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _timestamps() -> list[sa.Column]:
    return [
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
        "shop_members",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("shop_id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("role", sa.String(length=8), nullable=False),
        sa.Column("name", sa.String(length=80), nullable=False),
        *_timestamps(),
        sa.CheckConstraint(
            "role IN ('manager', 'seller')", name=op.f("ck_shop_members_role_valid")
        ),
        sa.ForeignKeyConstraint(
            ["shop_id"],
            ["shops.id"],
            name=op.f("fk_shop_members_shop_id_shops"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_shop_members_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_shop_members")),
        sa.UniqueConstraint("shop_id", "user_id", name=op.f("uq_shop_members_shop_id_user_id")),
    )
    op.create_index(op.f("ix_shop_members_shop_id"), "shop_members", ["shop_id"], unique=False)
    op.create_index(op.f("ix_shop_members_user_id"), "shop_members", ["user_id"], unique=False)
    _lock_down("shop_members")

    op.create_table(
        "shop_invites",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("shop_id", sa.UUID(), nullable=False),
        sa.Column("code", sa.String(length=8), nullable=False),
        sa.Column("role", sa.String(length=8), nullable=False),
        sa.Column("name", sa.String(length=80), nullable=False),
        sa.Column("created_by", sa.UUID(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("used_by", sa.UUID(), nullable=True),
        *_timestamps(),
        sa.CheckConstraint(
            "role IN ('manager', 'seller')", name=op.f("ck_shop_invites_role_valid")
        ),
        sa.ForeignKeyConstraint(
            ["shop_id"],
            ["shops.id"],
            name=op.f("fk_shop_invites_shop_id_shops"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name=op.f("fk_shop_invites_created_by_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["used_by"],
            ["users.id"],
            name=op.f("fk_shop_invites_used_by_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_shop_invites")),
        sa.UniqueConstraint("code", name=op.f("uq_shop_invites_code")),
    )
    op.create_index(op.f("ix_shop_invites_shop_id"), "shop_invites", ["shop_id"], unique=False)
    _lock_down("shop_invites")

    # Qui a vendu. Mise à NULL quand un compte est supprimé : faite par la clé étrangère
    # (profondeur de trigger > 1), donc permise par forbid_financial_update.
    op.add_column("sales", sa.Column("created_by", sa.UUID(), nullable=True))
    op.create_foreign_key(
        op.f("fk_sales_created_by_users"),
        "sales",
        "users",
        ["created_by"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint(op.f("fk_sales_created_by_users"), "sales", type_="foreignkey")
    op.drop_column("sales", "created_by")
    op.drop_index(op.f("ix_shop_invites_shop_id"), table_name="shop_invites")
    op.drop_table("shop_invites")
    op.drop_index(op.f("ix_shop_members_user_id"), table_name="shop_members")
    op.drop_index(op.f("ix_shop_members_shop_id"), table_name="shop_members")
    op.drop_table("shop_members")
