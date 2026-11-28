"""Règles du carnet de dettes, partagées par la synchronisation et (Phase 4) les rappels.

La même logique sera reproduite à l'identique dans l'application mobile.
"""

from dataclasses import dataclass
from datetime import date, datetime
from zoneinfo import ZoneInfo

DAKAR = ZoneInfo("Africa/Dakar")


def today_in_dakar(now: datetime | None = None) -> date:
    return (now or datetime.now(DAKAR)).astimezone(DAKAR).date()


@dataclass(frozen=True)
class DebtState:
    amount_remaining: int
    status: str  # open | partial | paid | late


def compute_debt_state(
    amount_initial: int, paid_total: int, due_date: date | None, today: date
) -> DebtState:
    """Reste à payer et statut d'une dette.

    - payé : plus rien à payer (un trop-perçu est ramené à 0, l'argent a bien été reçu) ;
    - en retard : il reste quelque chose et l'échéance est dépassée (même si paiement partiel,
      comme sur la maquette « Awa Ndiaye : 10 000 F payés · En retard ») ;
    - partiel : une partie est payée, l'échéance n'est pas dépassée ;
    - en cours : rien n'est payé, l'échéance n'est pas dépassée.
    """
    remaining = max(amount_initial - max(paid_total, 0), 0)
    if remaining == 0:
        status = "paid"
    elif due_date is not None and due_date < today:
        status = "late"
    elif paid_total > 0:
        status = "partial"
    else:
        status = "open"
    return DebtState(remaining, status)
