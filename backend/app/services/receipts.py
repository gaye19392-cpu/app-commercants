"""Reçu de vente en PDF (même contenu que le reçu du téléphone, domain/receipt.ts).

ReportLab : Python pur, aucune bibliothèque système à installer dans l'image Docker.
Format A6 (ticket), polices standard, montants en FCFA avec espaces.
"""

import io
import uuid

from reportlab.lib.colors import Color, HexColor
from reportlab.lib.pagesizes import A6
from reportlab.lib.units import mm
from reportlab.pdfgen.canvas import Canvas
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import not_found
from app.models import Customer, Debt, Receipt, Sale, SaleItem, SalePayment, Shop

GREEN = HexColor("#1B7F4C")
MUTED = HexColor("#5E6660")
RED = HexColor("#C8372D")
METHOD = {"cash": "en espèces", "wave": "par Wave", "orange_money": "par OM"}
METHOD_NAME = {"cash": "Espèces", "wave": "Wave", "orange_money": "OM"}


def fcfa(amount: int) -> str:
    return f"{amount:,}".replace(",", " ") + " F"


async def receipt_pdf(session: AsyncSession, shop: Shop, sale_id: uuid.UUID) -> bytes:
    sale = await session.get(Sale, sale_id)
    if sale is None or sale.shop_id != shop.id:
        raise not_found("vente")
    items = list(
        await session.scalars(
            select(SaleItem).where(SaleItem.sale_id == sale_id).order_by(SaleItem.created_at)
        )
    )
    receipt = await session.scalar(select(Receipt).where(Receipt.sale_id == sale_id))
    debt = await session.scalar(
        select(Debt).where(Debt.sale_id == sale_id, Debt.deleted_at.is_(None))
    )
    customer = await session.get(Customer, sale.customer_id) if sale.customer_id else None
    cancelled = await session.scalar(select(Sale.id).where(Sale.reverses_id == sale_id)) is not None
    remaining = debt.amount_remaining if debt else 0
    parts = list(
        await session.scalars(
            select(SalePayment)
            .where(SalePayment.sale_id == sale_id)
            .order_by(SalePayment.created_at, SalePayment.id)
        )
    )
    credit_part = sale.total - sum(p.amount for p in parts)

    lines = [(i.label, i.qty, i.unit_price, i.original_price) for i in items] or [
        ("Vente", 1, sale.total, None)
    ]
    buffer = io.BytesIO()
    width, height = A6
    pdf = Canvas(buffer, pagesize=A6)
    pdf.setTitle(f"Reçu {receipt.number if receipt else ''} – {shop.name}")
    x, right, y = 10 * mm, width - 10 * mm, height - 14 * mm

    def text(
        value: str,
        size: float = 9,
        color: Color | None = None,
        bold: bool = False,
        align: str = "left",
    ) -> None:
        pdf.setFont("Helvetica-Bold" if bold else "Helvetica", size)
        pdf.setFillColor(color or HexColor("#1F2421"))
        if align == "right":
            pdf.drawRightString(right, y, value)
        else:
            pdf.drawString(x, y, value)

    text(shop.name.upper(), 13, bold=True)
    y -= 5 * mm
    place = ", ".join(p for p in (shop.zone, shop.city) if p)
    for info in (place, shop.phone or ""):
        if info:
            text(info, 8, MUTED)
            y -= 4 * mm
    y -= 2 * mm
    text(f"Reçu n° {receipt.number if receipt else '—'}", 10, bold=True)
    text(sale.sold_at.strftime("%d/%m/%Y %H:%M"), 8, MUTED, align="right")
    y -= 5 * mm
    if customer:
        text(f"Client : {customer.name}", 8, MUTED)
        y -= 5 * mm
    for label, qty, price, original in lines:
        text(label[:38], 9)
        text(fcfa(qty * price), 9, align="right")
        y -= 3.8 * mm
        promo = f" (au lieu de {fcfa(original)})" if original and original > price else ""
        text(f"{qty} × {fcfa(price)}{promo}", 7, MUTED)
        y -= 5 * mm
    pdf.setStrokeColor(HexColor("#E6E1D8"))
    pdf.line(x, y + 2 * mm, right, y + 2 * mm)
    y -= 3 * mm
    if sale.discount > 0:
        text("Sous-total", 9, MUTED)
        text(fcfa(sale.total + sale.discount), 9, MUTED, align="right")
        y -= 5 * mm
        text("Remise fidélité" if sale.loyalty_reward else "Remise", 9, RED)
        text(f"−{fcfa(sale.discount)}", 9, RED, align="right")
        y -= 5 * mm
    text("Total", 11, GREEN, bold=True)
    text(fcfa(sale.total), 11, GREEN, bold=True, align="right")
    if remaining > 0:
        for label, value in (("Déjà payé", sale.total - remaining), ("Reste à payer", remaining)):
            y -= 5 * mm
            text(label, 9, bold=label == "Reste à payer")
            text(fcfa(value), 9, bold=label == "Reste à payer", align="right")
    if sale.payment_method == "mixed":
        # Détail des moyens de paiement (ex. Espèces 50 000 F, Wave 30 000 F, À crédit…).
        y -= 6 * mm
        text("Payé avec", 8, MUTED)
        details = [(METHOD_NAME.get(p.method, p.method), p.amount) for p in parts]
        if credit_part > 0:
            details.append(("À crédit", credit_part))
        for label, value in details:
            y -= 4.5 * mm
            text(label, 9)
            text(fcfa(value), 9, align="right")
    y -= 7 * mm
    if cancelled:
        status, color = "VENTE ANNULÉE", RED
    elif remaining == 0 and sale.payment_method == "mixed":
        status, color = "Payé en plusieurs moyens", GREEN
    elif remaining == 0:
        status, color = f"Payé {METHOD.get(sale.payment_method, 'en espèces')}", GREEN
    else:
        status, color = "Vente à crédit", GREEN
    text(status, 9, color, bold=True)
    y -= 6 * mm
    text("Merci pour votre confiance !", 8, MUTED)
    pdf.showPage()
    pdf.save()
    return buffer.getvalue()
