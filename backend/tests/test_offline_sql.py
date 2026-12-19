"""Le fichier supabase/schema_initial.sql (à coller dans le SQL Editor de Supabase)
doit être à jour avec les migrations et ne contenir aucun « %% » mal échappé."""

import contextlib
import io
import os
from pathlib import Path

from alembic.config import Config

from alembic import command

SQL_FILE = Path(__file__).parents[2] / "supabase" / "schema_initial.sql"


def _offline_sql() -> str:
    os.environ.setdefault("DATABASE_URL", "postgresql://postgres@localhost:5432/offline")
    os.environ.setdefault("SUPABASE_URL", "http://localhost:54321")
    buffer = io.StringIO()
    cfg = Config("alembic.ini", stdout=buffer)
    with contextlib.redirect_stdout(buffer):
        command.upgrade(cfg, "head", sql=True)
    return buffer.getvalue()


def test_offline_sql_has_no_double_percent() -> None:
    assert "%%" not in _offline_sql()


def test_supabase_sql_file_is_up_to_date() -> None:
    assert SQL_FILE.read_text(encoding="utf-8") == _offline_sql(), (
        "Régénérez le fichier : uv run alembic upgrade head --sql > ../supabase/schema_initial.sql"
    )


def test_marketplace_migration_file_is_up_to_date() -> None:
    """Fichier à coller dans Supabase pour une base déjà en version 0003."""
    os.environ.setdefault("DATABASE_URL", "postgresql://postgres@localhost:5432/offline")
    os.environ.setdefault("SUPABASE_URL", "http://localhost:54321")
    buffer = io.StringIO()
    cfg = Config("alembic.ini", stdout=buffer)
    with contextlib.redirect_stdout(buffer):
        command.upgrade(cfg, "0003:0004", sql=True)
    expected = buffer.getvalue()
    path = SQL_FILE.parent / "migration_0004_marketplace.sql"
    assert path.read_text(encoding="utf-8") == expected


def test_payments_migration_file_is_up_to_date() -> None:
    os.environ.setdefault("DATABASE_URL", "postgresql://postgres@localhost:5432/offline")
    os.environ.setdefault("SUPABASE_URL", "http://localhost:54321")
    buffer = io.StringIO()
    cfg = Config("alembic.ini", stdout=buffer)
    with contextlib.redirect_stdout(buffer):
        command.upgrade(cfg, "0004:0005", sql=True)
    path = SQL_FILE.parent / "migration_0005_paiements.sql"
    assert path.read_text(encoding="utf-8") == buffer.getvalue()


def test_moderation_migration_file_is_up_to_date() -> None:
    os.environ.setdefault("DATABASE_URL", "postgresql://postgres@localhost:5432/offline")
    os.environ.setdefault("SUPABASE_URL", "http://localhost:54321")
    buffer = io.StringIO()
    cfg = Config("alembic.ini", stdout=buffer)
    with contextlib.redirect_stdout(buffer):
        command.upgrade(cfg, "0005:0006", sql=True)
    path = SQL_FILE.parent / "migration_0006_moderation.sql"
    assert path.read_text(encoding="utf-8") == buffer.getvalue()


def test_profile_cash_migration_file_is_up_to_date() -> None:
    os.environ.setdefault("DATABASE_URL", "postgresql://postgres@localhost:5432/offline")
    os.environ.setdefault("SUPABASE_URL", "http://localhost:54321")
    buffer = io.StringIO()
    cfg = Config("alembic.ini", stdout=buffer)
    with contextlib.redirect_stdout(buffer):
        command.upgrade(cfg, "0006:0007", sql=True)
    path = SQL_FILE.parent / "migration_0007_profil_caisse.sql"
    assert path.read_text(encoding="utf-8") == buffer.getvalue()


def test_split_payment_migration_file_is_up_to_date() -> None:
    os.environ.setdefault("DATABASE_URL", "postgresql://postgres@localhost:5432/offline")
    os.environ.setdefault("SUPABASE_URL", "http://localhost:54321")
    buffer = io.StringIO()
    cfg = Config("alembic.ini", stdout=buffer)
    with contextlib.redirect_stdout(buffer):
        command.upgrade(cfg, "0007:0008", sql=True)
    path = SQL_FILE.parent / "migration_0008_paiement_multiple.sql"
    assert path.read_text(encoding="utf-8") == buffer.getvalue()


def test_cash_closing_migration_file_is_up_to_date() -> None:
    os.environ.setdefault("DATABASE_URL", "postgresql://postgres@localhost:5432/offline")
    os.environ.setdefault("SUPABASE_URL", "http://localhost:54321")
    buffer = io.StringIO()
    cfg = Config("alembic.ini", stdout=buffer)
    with contextlib.redirect_stdout(buffer):
        command.upgrade(cfg, "0008:0009", sql=True)
    path = SQL_FILE.parent / "migration_0009_cloture_caisse.sql"
    assert path.read_text(encoding="utf-8") == buffer.getvalue()


def test_stock_movement_migration_file_is_up_to_date() -> None:
    os.environ.setdefault("DATABASE_URL", "postgresql://postgres@localhost:5432/offline")
    os.environ.setdefault("SUPABASE_URL", "http://localhost:54321")
    buffer = io.StringIO()
    cfg = Config("alembic.ini", stdout=buffer)
    with contextlib.redirect_stdout(buffer):
        command.upgrade(cfg, "0009:0010", sql=True)
    path = SQL_FILE.parent / "migration_0010_pertes_inventaire.sql"
    assert path.read_text(encoding="utf-8") == buffer.getvalue()


def test_wholesale_migration_file_is_up_to_date() -> None:
    os.environ.setdefault("DATABASE_URL", "postgresql://postgres@localhost:5432/offline")
    os.environ.setdefault("SUPABASE_URL", "http://localhost:54321")
    buffer = io.StringIO()
    cfg = Config("alembic.ini", stdout=buffer)
    with contextlib.redirect_stdout(buffer):
        command.upgrade(cfg, "0010:0011", sql=True)
    path = SQL_FILE.parent / "migration_0011_prix_de_gros.sql"
    assert path.read_text(encoding="utf-8") == buffer.getvalue()


def test_barcode_migration_file_is_up_to_date() -> None:
    os.environ.setdefault("DATABASE_URL", "postgresql://postgres@localhost:5432/offline")
    os.environ.setdefault("SUPABASE_URL", "http://localhost:54321")
    buffer = io.StringIO()
    cfg = Config("alembic.ini", stdout=buffer)
    with contextlib.redirect_stdout(buffer):
        command.upgrade(cfg, "0011:0012", sql=True)
    path = SQL_FILE.parent / "migration_0012_code_barres.sql"
    assert path.read_text(encoding="utf-8") == buffer.getvalue()


def test_suppliers_migration_file_is_up_to_date() -> None:
    os.environ.setdefault("DATABASE_URL", "postgresql://postgres@localhost:5432/offline")
    os.environ.setdefault("SUPABASE_URL", "http://localhost:54321")
    buffer = io.StringIO()
    cfg = Config("alembic.ini", stdout=buffer)
    with contextlib.redirect_stdout(buffer):
        command.upgrade(cfg, "0012:0013", sql=True)
    path = SQL_FILE.parent / "migration_0013_fournisseurs.sql"
    assert path.read_text(encoding="utf-8") == buffer.getvalue()


def test_employees_migration_file_is_up_to_date() -> None:
    os.environ.setdefault("DATABASE_URL", "postgresql://postgres@localhost:5432/offline")
    os.environ.setdefault("SUPABASE_URL", "http://localhost:54321")
    buffer = io.StringIO()
    cfg = Config("alembic.ini", stdout=buffer)
    with contextlib.redirect_stdout(buffer):
        command.upgrade(cfg, "0013:0014", sql=True)
    path = SQL_FILE.parent / "migration_0014_employes.sql"
    assert path.read_text(encoding="utf-8") == buffer.getvalue()
