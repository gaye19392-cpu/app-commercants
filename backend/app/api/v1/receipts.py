"""Reçus en PDF (le téléphone sait aussi les produire hors ligne)."""

import uuid

from fastapi import APIRouter, Depends, Response

from app.api.deps import CurrentUser, SessionDep, get_shop_access
from app.core.config import get_settings
from app.core.rate_limit import rate_limit_user
from app.services.receipts import receipt_pdf

router = APIRouter(
    prefix="/receipts",
    tags=["reçus"],
    dependencies=[Depends(rate_limit_user(get_settings().rate_limit_default, "default"))],
)


@router.get(
    "/{sale_id}/pdf",
    summary="Reçu d'une vente en PDF",
    response_class=Response,
    responses={200: {"content": {"application/pdf": {}}}},
)
async def get_receipt_pdf(
    sale_id: uuid.UUID, shop_id: uuid.UUID, user: CurrentUser, session: SessionDep
) -> Response:
    shop, _ = await get_shop_access(shop_id, user, session)
    content = await receipt_pdf(session, shop, sale_id)
    return Response(
        content,
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="recu-{sale_id}.pdf"'},
    )
