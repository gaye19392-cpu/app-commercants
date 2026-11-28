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
