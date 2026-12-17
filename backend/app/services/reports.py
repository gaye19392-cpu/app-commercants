"""Rapports du module 1 : ventes, dépenses, bénéfice (même règle que sur le téléphone).

- bénéfice = ventes − dépenses du portefeuille « commerce » ;
- les dépenses « maison » sont affichées à part (« Argent de la maison ») ;
- une vente (ou dépense) annulée et son écriture d'annulation ne comptent ni l'une ni l'autre ;
- les ventes à crédit comptent dans les ventes du jour (l'argent est dû, la vente est faite) ;
- jours, semaines (lundi → dimanche) et mois calculés à l'heure de Dakar.
"""

import uuid
from datetime import date, datetime, time, timedelta
from typing import Literal

from sqlalchemy import Table, and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Debt, Expense, Sale, SaleItem, SalePayment
from app.services.debts import DAKAR

Period = Literal["day", "week", "month"]


def period_bounds(period: Period, today: date) -> tuple[date, date]:
    """Premier jour inclus, dernier jour exclu."""
    if period == "day":
        return today, today + timedelta(days=1)
    if period == "week":
        start = today - timedelta(days=today.weekday())
        return start, start + timedelta(days=7)
    start = today.replace(day=1)
    end = (start + timedelta(days=32)).replace(day=1)
    return start, end


def _at(d: date) -> datetime:
    return datetime.combine(d, time.min, tzinfo=DAKAR)


def _not_reversed(table: Table):  # type: ignore[no-untyped-def]
    reversed_ids = select(table.c.reverses_id).where(table.c.reverses_id.is_not(None))
    return and_(table.c.reverses_id.is_(None), table.c.id.not_in(reversed_ids))


async def summary(
    session: AsyncSession, shop_id: uuid.UUID, period: Period, today: date
) -> dict[str, object]:
    sales: Table = Sale.__table__  # type: ignore[assignment]
    expenses: Table = Expense.__table__  # type: ignore[assignment]
    items: Table = SaleItem.__table__  # type: ignore[assignment]
    debts: Table = Debt.__table__  # type: ignore[assignment]

    start, end = period_bounds(period, today)
    in_period_sales = and_(
        sales.c.shop_id == shop_id,
        sales.c.sold_at >= _at(start),
        sales.c.sold_at < _at(end),
        _not_reversed(sales),
    )
    in_period_expenses = and_(
        expenses.c.shop_id == shop_id,
        expenses.c.spent_at >= _at(start),
        expenses.c.spent_at < _at(end),
        _not_reversed(expenses),
    )

    sales_row = (
        await session.execute(
            select(func.coalesce(func.sum(sales.c.total), 0), func.count()).where(in_period_sales)
        )
    ).one()
    by_method = {
        method: int(total)
        for method, total in await session.execute(
            select(sales.c.payment_method, func.sum(sales.c.total))
            .where(in_period_sales)
            .group_by(sales.c.payment_method)
        )
    }
    # Ventes en plusieurs moyens : chaque part va dans son moyen, le reste est à crédit.
    mixed_total = by_method.pop("mixed", 0)
    if mixed_total:
        parts = SalePayment.__table__
        paid_parts = 0
        for method, total in await session.execute(
            select(parts.c.method, func.sum(parts.c.amount))
            .join(sales, sales.c.id == parts.c.sale_id)
            .where(in_period_sales, sales.c.payment_method == "mixed")
            .group_by(parts.c.method)
        ):
            by_method[method] = by_method.get(method, 0) + int(total)
            paid_parts += int(total)
        if mixed_total > paid_parts:
            by_method["credit"] = by_method.get("credit", 0) + mixed_total - paid_parts
    wallets = {
        wallet: int(total)
        for wallet, total in await session.execute(
            select(expenses.c.wallet, func.sum(expenses.c.amount))
            .where(in_period_expenses)
            .group_by(expenses.c.wallet)
        )
    }

    top = await session.execute(
        select(
            items.c.label,
            func.sum(items.c.qty).label("qty"),
            func.sum(items.c.qty * items.c.unit_price).label("revenue"),
        )
        .join(sales, sales.c.id == items.c.sale_id)
        .where(in_period_sales)
        .group_by(items.c.label)
        .order_by(func.sum(items.c.qty).desc(), items.c.label)
        .limit(5)
    )

    # Les 7 derniers jours (graphique), toujours jusqu'à aujourd'hui inclus.
    first_day = today - timedelta(days=6)
    day_col = func.date(func.timezone("Africa/Dakar", sales.c.sold_at))
    daily_sales = dict(
        (
            await session.execute(
                select(day_col, func.sum(sales.c.total))
                .where(
                    sales.c.shop_id == shop_id,
                    sales.c.sold_at >= _at(first_day),
                    sales.c.sold_at < _at(today + timedelta(days=1)),
                    _not_reversed(sales),
                )
                .group_by(day_col)
            )
        ).all()
    )
    exp_day = func.date(func.timezone("Africa/Dakar", expenses.c.spent_at))
    daily_expenses = dict(
        (
            await session.execute(
                select(exp_day, func.sum(expenses.c.amount))
                .where(
                    expenses.c.shop_id == shop_id,
                    expenses.c.wallet == "business",
                    expenses.c.spent_at >= _at(first_day),
                    expenses.c.spent_at < _at(today + timedelta(days=1)),
                    _not_reversed(expenses),
                )
                .group_by(exp_day)
            )
        ).all()
    )

    debt_row = (
        await session.execute(
            select(
                func.coalesce(func.sum(debts.c.amount_remaining), 0),
                func.count().filter(debts.c.status == "late"),
            ).where(
                debts.c.shop_id == shop_id,
                debts.c.deleted_at.is_(None),
                debts.c.status != "paid",
            )
        )
    ).one()

    sales_total = int(sales_row[0])
    business = wallets.get("business", 0)
    return {
        "period": period,
        "start": start,
        "end": end,
        "sales_total": sales_total,
        "sales_count": int(sales_row[1]),
        "sales_by_method": by_method,
        "expenses_business": business,
        "expenses_personal": wallets.get("personal", 0),
        "profit": sales_total - business,
        "debts_outstanding": int(debt_row[0]),
        "debts_late": int(debt_row[1]),
        "top_products": [
            {"label": label, "qty": int(qty), "revenue": int(revenue)}
            for label, qty, revenue in top
        ],
        "daily": [
            {
                "date": d,
                "sales": int(daily_sales.get(d, 0)),
                "expenses": int(daily_expenses.get(d, 0)),
            }
            for d in (first_day + timedelta(days=i) for i in range(7))
        ],
    }
