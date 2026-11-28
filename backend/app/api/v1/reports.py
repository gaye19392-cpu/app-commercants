"""Rapports : ce que j'ai gagné aujourd'hui, cette semaine, ce mois-ci."""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query

from app.api.deps import CurrentUser, SessionDep, get_owned_shop
from app.core.config import get_settings
from app.core.rate_limit import rate_limit_user
from app.schemas.reports import SummaryOut
from app.services import reports
from app.services.debts import today_in_dakar

router = APIRouter(
    prefix="/reports",
    tags=["rapports"],
    dependencies=[Depends(rate_limit_user(get_settings().rate_limit_default, "default"))],
)


@router.get("/summary", response_model=SummaryOut, summary="Ventes, dépenses et bénéfice")
async def summary(
    user: CurrentUser,
    session: SessionDep,
    shop_id: uuid.UUID,
    period: Annotated[Literal["day", "week", "month"], Query()] = "day",
) -> SummaryOut:
    await get_owned_shop(shop_id, user, session)
    data = await reports.summary(session, shop_id, period, today_in_dakar())
    return SummaryOut.model_validate(data)
