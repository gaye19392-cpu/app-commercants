"""Phase 0 : le schéma applique lui-même les règles critiques."""

import uuid

import psycopg
import pytest
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import create_engine

from app.models import SYNCED_MODELS, Base

USER_ID = uuid.UUID("11111111-1111-1111-1111-111111111111")
SHOP_ID = uuid.UUID("22222222-2222-2222-2222-222222222222")


@pytest.fixture
def shop(conn: psycopg.Connection) -> uuid.UUID:
    conn.execute(
        "INSERT INTO users (id, auth_user_id, phone) VALUES (%s, %s, '+221771234567')",
        (USER_ID, uuid.uuid4()),
    )
    conn.execute(
        "INSERT INTO shops (id, owner_id, name, activity_type) "
        "VALUES (%s, %s, 'Boutique Moussa', 'food')",
        (SHOP_ID, USER_ID),
    )
    return SHOP_ID


def _insert_sale(conn: psycopg.Connection, shop_id: uuid.UUID, **extra: object) -> uuid.UUID:
    sale_id = uuid.uuid4()
    cols = {"id": sale_id, "shop_id": shop_id, "total": 2500, "payment_method": "cash"} | extra
    names = ", ".join(cols)
    marks = ", ".join(["%s"] * len(cols))
    query = f"INSERT INTO sales ({names}, sold_at) VALUES ({marks}, now())"  # noqa: S608
    conn.execute(query, tuple(cols.values()))
    return sale_id


def test_models_and_migrations_are_in_sync(database_url: str) -> None:
    engine = create_engine(database_url.replace("postgresql://", "postgresql+psycopg://", 1))
    with engine.connect() as connection:
        ctx = MigrationContext.configure(connection, opts={"compare_type": True})
        diff = [
            d
            for d in compare_metadata(ctx, Base.metadata)
            if not (d[0] == "remove_table" and d[1].name == "spatial_ref_sys")
        ]
    assert diff == []


def test_postgis_is_installed(conn: psycopg.Connection) -> None:
    row = conn.execute("SELECT extname FROM pg_extension WHERE extname = 'postgis'").fetchone()
    assert row is not None


def test_rls_enabled_on_every_application_table(conn: psycopg.Connection) -> None:
    rows = conn.execute(
        "SELECT relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace "
        "WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity "
        "AND relname <> 'spatial_ref_sys'"
    ).fetchall()
    assert rows == []


def test_sales_are_immutable(conn: psycopg.Connection, shop: uuid.UUID) -> None:
    sale_id = _insert_sale(conn, shop)
    with pytest.raises(psycopg.errors.CheckViolation, match="immuable"):
        conn.execute("UPDATE sales SET total = 1 WHERE id = %s", (sale_id,))


@pytest.mark.parametrize("table", ["sale_items", "expenses", "payments"])
def test_other_financial_tables_are_immutable(conn: psycopg.Connection, table: str) -> None:
    triggers = conn.execute(
        "SELECT tgname FROM pg_trigger WHERE tgrelid = %s::regclass AND NOT tgisinternal",
        (table,),
    ).fetchall()
    assert (f"trg_{table}_immutable",) in triggers


def test_reversal_points_to_original_sale_only_once(
    conn: psycopg.Connection, shop: uuid.UUID
) -> None:
    original = _insert_sale(conn, shop)
    _insert_sale(conn, shop, reverses_id=original)
    with pytest.raises(psycopg.errors.UniqueViolation):
        _insert_sale(conn, shop, reverses_id=original)


def test_update_moves_row_forward_in_sync_stream(conn: psycopg.Connection, shop: uuid.UUID) -> None:
    customer_id = uuid.uuid4()
    conn.execute(
        "INSERT INTO customers (id, shop_id, name) VALUES (%s, %s, 'Awa')", (customer_id, shop)
    )
    (before,) = conn.execute(
        "SELECT server_seq FROM customers WHERE id = %s", (customer_id,)
    ).fetchone() or (None,)
    conn.execute("UPDATE customers SET name = 'Awa Ndiaye' WHERE id = %s", (customer_id,))
    (after,) = conn.execute(
        "SELECT server_seq FROM customers WHERE id = %s", (customer_id,)
    ).fetchone() or (None,)
    assert before is not None and after is not None and after > before


def test_deleting_customer_keeps_sales(conn: psycopg.Connection, shop: uuid.UUID) -> None:
    customer_id = uuid.uuid4()
    conn.execute(
        "INSERT INTO customers (id, shop_id, name) VALUES (%s, %s, 'Awa')", (customer_id, shop)
    )
    sale_id = _insert_sale(conn, shop, customer_id=customer_id)
    conn.execute("DELETE FROM customers WHERE id = %s", (customer_id,))
    row = conn.execute("SELECT customer_id FROM sales WHERE id = %s", (sale_id,)).fetchone()
    assert row == (None,)


@pytest.mark.parametrize(
    ("sql", "params"),
    [
        (
            "INSERT INTO sales (id, shop_id, total, payment_method, sold_at) "
            "VALUES (gen_random_uuid(), %s, 100, 'bitcoin', now())",
            "shop",
        ),
        (
            "INSERT INTO sales (id, shop_id, total, payment_method, sold_at) "
            "VALUES (gen_random_uuid(), %s, -5, 'cash', now())",
            "shop",
        ),
        (
            "INSERT INTO expenses (id, shop_id, amount, category, wallet, spent_at) "
            "VALUES (gen_random_uuid(), %s, 500, 'goods', 'bank', now())",
            "shop",
        ),
    ],
)
def test_invalid_values_are_rejected(
    conn: psycopg.Connection, shop: uuid.UUID, sql: str, params: str
) -> None:
    with pytest.raises(psycopg.errors.CheckViolation):
        conn.execute(sql, (shop,))


def test_phone_must_be_international(conn: psycopg.Connection) -> None:
    with pytest.raises(psycopg.errors.CheckViolation):
        conn.execute(
            "INSERT INTO users (id, auth_user_id, phone) VALUES (%s, %s, '771234567')",
            (uuid.uuid4(), uuid.uuid4()),
        )


def test_every_synced_table_has_sync_columns() -> None:
    required = {
        "id",
        "shop_id",
        "created_at",
        "updated_at",
        "deleted_at",
        "version",
        "device_id",
        "server_seq",
    }
    for model in SYNCED_MODELS:
        assert required <= set(model.__table__.columns.keys()), model.__tablename__
