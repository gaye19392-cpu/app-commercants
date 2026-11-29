"""Pages de fin de paiement (le prestataire y renvoie le client : ?payment=… ou ?token=…).

Elles vérifient l'état auprès de PayDunya (au cas où la notification IPN arrive après)
puis invitent à revenir dans l'application."""

import uuid
from pathlib import Path

from fastapi import APIRouter, Request
from fastapi.responses import HTMLResponse
from fastapi.templating import Jinja2Templates

from app.api.deps import SessionDep
from app.models import OnlinePayment
from app.services import payments

templates = Jinja2Templates(directory=Path(__file__).parents[1] / "templates")
router = APIRouter(tags=["public"], include_in_schema=False)

PAGES = {
    "completed": ("✓", "#1B7F4B", "Paiement reçu", "Merci ! Votre paiement est confirmé."),
    "pending": (
        "…",
        "#A85A06",
        "Paiement en cours",
        "La confirmation peut prendre quelques minutes. Vous pouvez retourner dans l'application.",
    ),
    "cancelled": (
        "✕",
        "#5C665F",
        "Paiement annulé",
        "Aucun montant n'a été prélevé. Vous pouvez réessayer depuis l'application.",
    ),
    "failed": (
        "✕",
        "#C0392B",
        "Paiement refusé",
        "Le paiement n'a pas abouti. Vous pouvez réessayer depuis l'application.",
    ),
}


async def _page(
    request: Request, session: SessionDep, token: str | None, payment_id: str | None, default: str
) -> HTMLResponse:
    status = default
    payment = await payments.by_token(session, token) if token else None
    if payment is None and payment_id:
        try:
            payment = await session.get(OnlinePayment, uuid.UUID(payment_id))
        except ValueError:
            payment = None
    if payment is not None:
        await payments.refresh(session, payment)
        await session.commit()
        status = payment.status if payment.status != "pending" else default
    icon, color, title, text = PAGES[status]
    return templates.TemplateResponse(
        request, "payment.html", {"icon": icon, "color": color, "title": title, "text": text}
    )


@router.get("/paiement/retour", response_class=HTMLResponse)
async def payment_return(
    request: Request, session: SessionDep, token: str | None = None, payment: str | None = None
) -> HTMLResponse:
    return await _page(request, session, token, payment, "pending")


@router.get("/paiement/annule", response_class=HTMLResponse)
async def payment_cancel(
    request: Request, session: SessionDep, token: str | None = None, payment: str | None = None
) -> HTMLResponse:
    return await _page(request, session, token, payment, "cancelled")
