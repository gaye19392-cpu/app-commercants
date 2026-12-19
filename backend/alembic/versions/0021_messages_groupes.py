"""Messages groupés aux clients.

- customers.promo_consent / promo_consent_at : accord du client pour recevoir les promotions
  et nouveautés, distinct de l'accord pour les rappels de dette (sms_consent).
- Nouvelle table campaigns : message (modèle, texte, canal WhatsApp ou SMS), destinataires
  en JSON et clients déjà servis. Patron et gérant seulement.
- Row Level Security sans politique, comme partout.

Revision ID: 0021
Revises: 0020
Create Date: 2026-12-19 18:00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0021"
down_revision: str | Sequence[str] | None = "0020"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "customers",
        sa.Column("promo_consent", sa.Boolean(), server_default=sa.text("false"), nullable=False),
    )
    op.add_column(
        "customers", sa.Column("promo_consent_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.create_table(
        "campaigns",
        sa.Column("template", sa.String(length=10), nullable=False),
        sa.Column("channel", sa.String(length=10), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("greeting", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("product_id", sa.UUID(), nullable=True),
        sa.Column("recipients", sa.Text(), nullable=False),
        sa.Column("sent", sa.Text(), server_default=sa.text("'[]'"), nullable=False),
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
        sa.CheckConstraint(
            "template IN ('promo', 'new', 'restock', 'holiday', 'free')",
            name=op.f("ck_campaigns_template_valid"),
        ),
        sa.CheckConstraint(
            "channel IN ('whatsapp', 'sms')", name=op.f("ck_campaigns_channel_valid")
        ),
        sa.CheckConstraint(
            "length(message) BETWEEN 1 AND 1000", name=op.f("ck_campaigns_message_size")
        ),
        sa.CheckConstraint(
            "length(recipients) <= 60000", name=op.f("ck_campaigns_recipients_size")
        ),
        sa.CheckConstraint("length(sent) <= 30000", name=op.f("ck_campaigns_sent_size")),
        sa.ForeignKeyConstraint(
            ["product_id"],
            ["products.id"],
            name=op.f("fk_campaigns_product_id_products"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["shop_id"], ["shops.id"], name=op.f("fk_campaigns_shop_id_shops"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_campaigns")),
    )
    op.create_index("ix_campaigns_shop_seq", "campaigns", ["shop_id", "server_seq"], unique=False)
    # Modifiable (clients servis au fur et à mesure) : nouveau server_seq à chaque modification.
    op.execute(
        "CREATE TRIGGER trg_campaigns_sync_seq BEFORE UPDATE ON campaigns "
        "FOR EACH ROW EXECUTE FUNCTION bump_sync_seq()"
    )
    op.execute("ALTER TABLE campaigns ENABLE ROW LEVEL SECURITY")
    op.execute(
        """
        DO $$
        DECLARE r text;
        BEGIN
            FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
                    EXECUTE 'REVOKE ALL ON TABLE campaigns FROM ' || quote_ident(r);
                END IF;
            END LOOP;
        END $$;
        """
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS trg_campaigns_sync_seq ON campaigns")
    op.drop_index("ix_campaigns_shop_seq", table_name="campaigns")
    op.drop_table("campaigns")
    op.drop_column("customers", "promo_consent_at")
    op.drop_column("customers", "promo_consent")
