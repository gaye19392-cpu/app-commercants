"""Rapports : ce que j'ai gagné aujourd'hui, cette semaine, ce mois-ci."""

import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query

from app.api.deps import MANAGERS, CurrentUser, SessionDep, get_owned_shop, get_shop_access
from app.core.config import get_settings
from app.core.errors import not_found
from app.core.rate_limit import rate_limit_user
from app.models import TrustScore
from app.schemas.reports import ConsentIn, SummaryOut, TrustScoreOut
from app.services import reports, trust
from app.services.accounts import audit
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
    await get_shop_access(shop_id, user, session, MANAGERS)
    data = await reports.summary(session, shop_id, period, today_in_dakar())
    return SummaryOut.model_validate(data)


def _trust_out(row: TrustScore) -> TrustScoreOut:
    base = get_settings().public_base_url.rstrip("/")
    return TrustScoreOut(
        id=str(row.id),
        score=row.score,
        level=row.level,
        factors=row.factors["factors"],
        computed_at=row.computed_at.isoformat(),
        shared_with_consent=row.shared_with_consent,
        verify_url=f"{base}/v/{row.id}" if row.shared_with_consent else None,
    )


@router.post(
    "/trust-score",
    response_model=TrustScoreOut,
    summary="Calculer mon score de confiance (expliqué)",
)
async def compute_trust_score(
    user: CurrentUser, session: SessionDep, shop_id: uuid.UUID
) -> TrustScoreOut:
    await get_owned_shop(shop_id, user, session)
    row = await trust.compute_and_store(session, shop_id, today_in_dakar())
    await session.commit()
    return _trust_out(row)


@router.put(
    "/trust-score/{score_id}/consent",
    response_model=TrustScoreOut,
    summary="Partager ou ne plus partager ce rapport (consentement explicite et révocable)",
)
async def set_trust_consent(
    score_id: uuid.UUID, data: ConsentIn, user: CurrentUser, session: SessionDep, shop_id: uuid.UUID
) -> TrustScoreOut:
    await get_owned_shop(shop_id, user, session)
    row = await session.get(TrustScore, score_id)
    if row is None or row.shop_id != shop_id:
        raise not_found("rapport")
    row.shared_with_consent = data.shared
    await audit(
        session,
        user.id,
        "trust_score_shared" if data.shared else "trust_score_revoked",
        score_id=str(score_id),
    )
    await session.commit()
    return _trust_out(row)
