"""Score de confiance (module 8) : 0 à 100, EXPLIQUÉ facteur par facteur.

Ce n'est pas une décision de crédit : c'est un résumé de l'activité enregistrée dans
l'application, que le commerçant peut choisir de montrer (consentement explicite et révocable).

Facteurs et pondérations (total 100) :
1. Régularité de saisie (30) : jours avec au moins une vente sur les 60 derniers jours
   (ou depuis la première vente si le compte est plus récent, minimum 14 jours).
2. Ancienneté (15) : jours depuis la première vente, plein à 180 jours.
3. Volume d'activité (20) : ventes mensuelles moyennes sur 3 mois, échelle logarithmique,
   plein à 500 000 F par mois.
4. Remboursements des clients (20) : part des dettes échues soldées à temps sur 180 jours ;
   neutre (10) s'il n'y a pas encore de dette échue.
5. Suivi des dépenses (15) : semaines avec au moins une dépense notée, sur les 12 dernières.
"""

import math
import uuid
from dataclasses import asdict, dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Any

from sqlalchemy import and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Debt, Expense, Payment, Sale, TrustScore
from app.services.debts import DAKAR


@dataclass(frozen=True)
class Metrics:
    active_days_60: int  # jours avec au moins une vente
    window_days: int  # taille de la fenêtre observée (14 à 60)
    days_since_first_sale: int
    avg_monthly_sales: float
    debts_due: int  # dettes échues sur 180 jours
    debts_paid_on_time: int
    expense_weeks_12: int


@dataclass(frozen=True)
class Factor:
    key: str
    label: str
    points: int
    max_points: int
    detail: str
    tip: str


def _fcfa(amount: float) -> str:
    return f"{round(amount):,}".replace(",", " ") + " F"


def _pts(max_points: int, ratio: float) -> int:
    """Arrondi « à la demi supérieure » (12,5 → 13), plus intuitif que l'arrondi bancaire."""
    return math.floor(max_points * ratio + 0.5)


def compute_score(m: Metrics) -> tuple[int, str, list[Factor]]:
    regularity = m.active_days_60 / max(m.window_days, 1)
    seniority = min(m.days_since_first_sale / 180, 1)
    volume = min(math.log10(1 + max(m.avg_monthly_sales, 0)) / math.log10(1 + 500_000), 1)
    repayments = 0.5 if m.debts_due == 0 else m.debts_paid_on_time / m.debts_due
    expenses = min(m.expense_weeks_12 / 12, 1)

    factors = [
        Factor(
            "regularity",
            "Régularité de saisie",
            _pts(30, regularity),
            30,
            f"{m.active_days_60} jours avec des ventes notées sur {m.window_days}.",
            "Notez vos ventes chaque jour, même les petites.",
        ),
        Factor(
            "seniority",
            "Ancienneté",
            _pts(15, seniority),
            15,
            f"{m.days_since_first_sale} jours depuis la première vente notée.",
            "Ce facteur augmente tout seul avec le temps (plein à 6 mois).",
        ),
        Factor(
            "volume",
            "Volume d'activité",
            _pts(20, volume),
            20,
            f"Ventes moyennes : {_fcfa(m.avg_monthly_sales)} par mois (3 derniers mois).",
            "Notez toutes vos ventes, y compris celles payées par Wave ou Orange Money.",
        ),
        Factor(
            "repayments",
            "Remboursements des clients",
            _pts(20, repayments),
            20,
            (
                f"{m.debts_paid_on_time} dettes soldées à temps sur {m.debts_due} échues."
                if m.debts_due
                else "Pas encore de dette arrivée à échéance : note neutre."
            ),
            "Fixez une échéance à chaque vente à crédit et envoyez des rappels.",
        ),
        Factor(
            "expenses",
            "Suivi des dépenses",
            _pts(15, expenses),
            15,
            f"Dépenses notées pendant {m.expense_weeks_12} semaines sur les 12 dernières.",
            "Notez vos dépenses, en séparant le commerce et la maison.",
        ),
    ]
    score = max(0, min(100, sum(f.points for f in factors)))
    level = "très bon" if score >= 70 else "bon" if score >= 40 else "à construire"
    return score, level, factors


def _day(col: Any) -> Any:
    return func.date(func.timezone("Africa/Dakar", col))


async def gather_metrics(session: AsyncSession, shop_id: uuid.UUID, today: date) -> Metrics:
    def at(d: date) -> datetime:
        return datetime.combine(d, datetime.min.time(), tzinfo=DAKAR)

    reversed_sales = select(Sale.reverses_id).where(Sale.reverses_id.is_not(None))
    valid_sales = and_(
        Sale.shop_id == shop_id, Sale.reverses_id.is_(None), Sale.id.not_in(reversed_sales)
    )

    first_sale = await session.scalar(select(func.min(Sale.sold_at)).where(valid_sales))
    days_since_first = (today - first_sale.astimezone(DAKAR).date()).days + 1 if first_sale else 0
    window = max(14, min(60, days_since_first)) if days_since_first else 60
    active = await session.scalar(
        select(func.count(func.distinct(_day(Sale.sold_at)))).where(
            valid_sales, Sale.sold_at >= at(today - timedelta(days=window - 1))
        )
    )
    total_90 = await session.scalar(
        select(func.coalesce(func.sum(Sale.total), 0)).where(
            valid_sales, Sale.sold_at >= at(today - timedelta(days=89))
        )
    )
    months = max(1.0, min(3.0, days_since_first / 30)) if days_since_first else 3.0

    since = today - timedelta(days=180)
    reversed_payments = select(Payment.reverses_id).where(Payment.reverses_id.is_not(None))
    last_payment = (
        select(Payment.debt_id, func.max(Payment.paid_at).label("last"))
        .where(Payment.reverses_id.is_(None), Payment.id.not_in(reversed_payments))
        .group_by(Payment.debt_id)
        .subquery()
    )
    due_rows = (
        await session.execute(
            select(Debt.status, Debt.due_date, last_payment.c.last)
            .outerjoin(last_payment, last_payment.c.debt_id == Debt.id)
            .where(
                Debt.shop_id == shop_id,
                Debt.deleted_at.is_(None),
                Debt.due_date.is_not(None),
                Debt.due_date < today,
                Debt.due_date >= since,
            )
        )
    ).all()
    on_time = sum(
        1
        for status, due, last in due_rows
        if status == "paid" and last is not None and last.astimezone(DAKAR).date() <= due
    )

    reversed_expenses = select(Expense.reverses_id).where(Expense.reverses_id.is_not(None))
    weeks = await session.scalar(
        select(
            func.count(
                func.distinct(
                    func.date_trunc("week", func.timezone("Africa/Dakar", Expense.spent_at))
                )
            )
        ).where(
            Expense.shop_id == shop_id,
            Expense.reverses_id.is_(None),
            Expense.id.not_in(reversed_expenses),
            Expense.spent_at >= at(today - timedelta(weeks=12)),
        )
    )
    return Metrics(
        active_days_60=int(active or 0),
        window_days=window,
        days_since_first_sale=days_since_first,
        avg_monthly_sales=float(total_90 or 0) / months,
        debts_due=len(due_rows),
        debts_paid_on_time=on_time,
        expense_weeks_12=int(weeks or 0),
    )


async def compute_and_store(session: AsyncSession, shop_id: uuid.UUID, today: date) -> TrustScore:
    score, level, factors = compute_score(await gather_metrics(session, shop_id, today))
    row = TrustScore(
        id=uuid.uuid4(),
        shop_id=shop_id,
        score=score,
        level=level,
        factors={"factors": [asdict(f) for f in factors]},
        computed_at=datetime.now(UTC),
        shared_with_consent=False,
    )
    session.add(row)
    await session.flush()
    return row
