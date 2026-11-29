"""Paiements en ligne : abonnement premium et commandes du marketplace.

Le téléphone ouvre la page de paiement PayDunya (Wave, Orange Money, Free Money, carte).
Le paiement n'est considéré comme reçu qu'après vérification auprès de PayDunya
(`refresh`), déclenchée par la notification IPN, le retour sur la page de fin de
paiement, ou le téléphone qui demande l'état. Chaque déclenchement est idempotent.
"""

import logging
import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.errors import AppError, not_found
from app.models import Listing, OnlinePayment, Order, User
from app.services import push, subscriptions
from app.services.payment_providers import (
    Notification,
    PaymentProvider,
    PaymentProviderError,
    get_payment_provider,
)
from app.services.push import PushMessage

logger = logging.getLogger("app.payments")

FINAL = ("completed", "cancelled", "failed")


def provider_or_error() -> PaymentProvider:
    provider = get_payment_provider()
    if provider is None:
        raise AppError(
            409, "online_payment_unavailable", "Le paiement en ligne n'est pas encore disponible."
        )
    return provider


def _urls(payment_id: uuid.UUID, provider: str) -> dict[str, str]:
    base = get_settings().public_base_url.rstrip("/")
    return {
        "return_url": f"{base}/paiement/retour?payment={payment_id}",
        "cancel_url": f"{base}/paiement/annule?payment={payment_id}",
        "callback_url": f"{base}/api/v1/payments/{provider}/ipn",
    }


async def _start(
    session: AsyncSession,
    user: User,
    *,
    kind: str,
    amount: int,
    description: str,
    items: list[dict[str, object]],
    order_id: uuid.UUID | None = None,
    months: int | None = None,
) -> OnlinePayment:
    provider = provider_or_error()
    payment = OnlinePayment(
        id=uuid.uuid4(),
        user_id=user.id,
        kind=kind,
        order_id=order_id,
        months=months,
        amount=amount,
        provider=provider.name,
        status="pending",
    )
    session.add(payment)
    await session.flush()
    try:
        checkout = await provider.create_checkout(
            amount=amount,
            description=description,
            items=items,
            custom_data={"payment_id": str(payment.id)},
            reference=str(payment.id),
            phone=user.phone,
            **_urls(payment.id, provider.name),
        )
    except PaymentProviderError as exc:
        raise AppError(
            502, "payment_provider_error", "Le service de paiement ne répond pas. Réessayez."
        ) from exc
    payment.provider_token = checkout.token
    payment.checkout_url = checkout.url
    await session.flush()
    return payment


async def start_subscription(session: AsyncSession, user: User, months: int) -> OnlinePayment:
    if months not in (1, 12):
        raise AppError(422, "validation_error", "Durée : 1 ou 12 mois.")
    s = get_settings()
    amount = s.premium_price_year if months == 12 else s.premium_price_month * months
    label = "Premium Mon Commerce · " + ("1 an" if months == 12 else "1 mois")
    return await _start(
        session,
        user,
        kind="subscription",
        amount=amount,
        months=months,
        description=label,
        items=[{"name": label, "quantity": 1, "unit_price": amount, "total_price": amount}],
    )


async def start_order(
    session: AsyncSession, user: User, order: Order, listing: Listing
) -> OnlinePayment:
    items: list[dict[str, object]] = [
        {
            "name": listing.title[:60],
            "quantity": 1,
            "unit_price": order.price,
            "total_price": order.price,
        }
    ]
    if order.delivery_fee:
        items.append(
            {
                "name": "Livraison",
                "quantity": 1,
                "unit_price": order.delivery_fee,
                "total_price": order.delivery_fee,
            }
        )
    return await _start(
        session,
        user,
        kind="order",
        amount=order.total,
        order_id=order.id,
        description=f"Commande : {listing.title[:80]}",
        items=items,
    )


async def _apply(
    session: AsyncSession, payment: OnlinePayment, status: str, receipt: str | None
) -> None:
    if payment.status in FINAL or status == "pending":
        return
    now = datetime.now(UTC)
    payment.status = status
    payment.receipt_url = receipt
    if status == "completed":
        payment.completed_at = now
        if payment.kind == "subscription":
            user = await session.get(User, payment.user_id)
            assert user is not None and payment.months
            plan = await subscriptions.activate(
                session,
                user,
                payment.months,
                payment.provider,
                payment.provider_token or str(payment.id),
            )
            end = plan.current_period_end.strftime("%d/%m/%Y") if plan.current_period_end else ""
            push.queue(
                session,
                user.id,
                PushMessage(
                    "Premium activé",
                    f"Merci ! Premium actif jusqu'au {end}.",
                    {"type": "subscription"},
                ),
            )
        elif payment.order_id:
            order = await session.get(Order, payment.order_id)
            if order is not None and order.status == "unpaid":
                order.status = "pending"  # visible par le vendeur, qui confirme ensuite
                order.paid_at = now
                listing = await session.get(Listing, order.listing_id)
                from app.services.marketplace import notify_new_order

                notify_new_order(session, order, listing.title if listing else "Commande")
                push.queue(
                    session,
                    order.buyer_id,
                    PushMessage(
                        "Paiement reçu",
                        "Le vendeur va confirmer votre commande.",
                        {"type": "order", "order_id": str(order.id), "role": "buyer"},
                    ),
                )
    elif payment.order_id:
        order = await session.get(Order, payment.order_id)
        if order is not None and order.status == "unpaid":
            order.status = "cancelled"
    await session.flush()


async def refresh(session: AsyncSession, payment: OnlinePayment) -> OnlinePayment:
    """Demande l'état au prestataire et l'applique (sans effet si déjà terminé)."""
    if payment.status in FINAL or not payment.provider_token:
        return payment
    provider = get_payment_provider()
    if provider is None:
        return payment
    try:
        confirmation = await provider.confirm(payment.provider_token)
    except PaymentProviderError:
        return payment  # on réessaiera plus tard
    status = confirmation.status
    if status == "completed" and confirmation.total_amount != payment.amount:
        logger.error(
            "paiement_montant_incorrect",
            extra={
                "payment_id": str(payment.id),
                "expected": payment.amount,
                "received": confirmation.total_amount,
            },
        )
        status = "failed"
    if status not in ("pending", *FINAL):
        return payment
    await _apply(session, payment, status, confirmation.receipt_url)
    return payment


async def handle_notification(session: AsyncSession, note: Notification) -> None:
    """Notification authentique du prestataire. Avec état et montant (PayTech, signés),
    on les applique après contrôle du montant ; sinon on redemande l'état (PayDunya)."""
    payment = await by_token(session, note.token)
    if payment is None:
        return
    if note.status is None:
        await refresh(session, payment)
        return
    status = note.status
    if status == "completed" and note.amount is not None and note.amount != payment.amount:
        logger.error(
            "paiement_montant_incorrect",
            extra={
                "payment_id": str(payment.id),
                "expected": payment.amount,
                "received": note.amount,
            },
        )
        status = "failed"
    await _apply(session, payment, status, None)


async def by_token(session: AsyncSession, token: str) -> OnlinePayment | None:
    return await session.scalar(select(OnlinePayment).where(OnlinePayment.provider_token == token))


async def mine(session: AsyncSession, user: User, payment_id: uuid.UUID) -> OnlinePayment:
    payment = await session.get(OnlinePayment, payment_id)
    if payment is None or payment.user_id != user.id:
        raise not_found("paiement")
    return payment
