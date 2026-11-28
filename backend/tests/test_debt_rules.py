"""Règles de calcul du reste à payer et du statut d'une dette (sans base de données)."""

from datetime import date

import pytest

from app.services.debts import compute_debt_state

TODAY = date(2026, 6, 15)


@pytest.mark.parametrize(
    ("initial", "paid", "due", "expected"),
    [
        (25000, 0, date(2026, 6, 20), (25000, "open")),
        (25000, 10000, date(2026, 6, 20), (15000, "partial")),
        (25000, 10000, date(2026, 6, 10), (15000, "late")),
        (25000, 0, date(2026, 6, 14), (25000, "late")),
        (25000, 0, TODAY, (25000, "open")),  # échéance aujourd'hui : pas encore en retard
        (25000, 25000, date(2026, 6, 10), (0, "paid")),
        (25000, 30000, None, (0, "paid")),  # trop-perçu ramené à 0
        (25000, 0, None, (25000, "open")),
    ],
)
def test_compute_debt_state(
    initial: int, paid: int, due: date | None, expected: tuple[int, str]
) -> None:
    state = compute_debt_state(initial, paid, due, TODAY)
    assert (state.amount_remaining, state.status) == expected
