"""Reçus PDF côté serveur."""

import uuid

import httpx

from tests.conftest import make_token
from tests.helpers import change, onboard, push

NOW = "2026-06-20T09:30:00Z"


async def test_receipt_pdf_for_a_product_sale(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    sale, rice = uuid.uuid4(), uuid.uuid4()
    await push(
        client,
        shop,
        [
            change("products", rice, name="Riz parfumé 5 kg", sell_price=2500, stock_qty=10),
            change("sales", sale, total=5000, payment_method="cash", sold_at=NOW),
            change(
                "sale_items",
                sale_id=str(sale),
                product_id=str(rice),
                label="Riz parfumé 5 kg",
                qty=2,
                unit_price=2500,
            ),
            change("receipts", sale_id=str(sale), number="0048"),
        ],
    )
    r = await client.get(f"/receipts/{sale}/pdf", params={"shop_id": str(shop)})
    assert r.status_code == 200
    assert r.headers["content-type"] == "application/pdf"
    assert r.content.startswith(b"%PDF")
    assert len(r.content) > 1000


async def test_receipt_pdf_with_a_promotion_and_a_discount(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    sale = uuid.uuid4()
    await push(
        client,
        shop,
        [
            change("sales", sale, total=1700, discount=100, payment_method="cash", sold_at=NOW),
            change(
                "sale_items",
                sale_id=str(sale),
                label="Riz",
                qty=2,
                unit_price=900,
                original_price=1000,
            ),
            change("receipts", sale_id=str(sale), number="0049"),
        ],
    )
    r = await client.get(f"/receipts/{sale}/pdf", params={"shop_id": str(shop)})
    assert r.status_code == 200 and r.content.startswith(b"%PDF")


async def test_receipt_pdf_for_a_credit_sale(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    customer, sale = uuid.uuid4(), uuid.uuid4()
    await push(
        client,
        shop,
        [
            change("customers", customer, name="Awa Ndiaye"),
            change(
                "sales",
                sale,
                customer_id=str(customer),
                total=25000,
                payment_method="credit",
                sold_at=NOW,
            ),
            change("debts", customer_id=str(customer), sale_id=str(sale), amount_initial=25000),
        ],
    )
    r = await client.get(f"/receipts/{sale}/pdf", params={"shop_id": str(shop)})
    assert r.status_code == 200 and r.content.startswith(b"%PDF")


async def test_receipt_pdf_for_a_sale_paid_with_several_methods(client: httpx.AsyncClient) -> None:
    shop = await onboard(client)
    customer, sale = uuid.uuid4(), uuid.uuid4()
    await push(
        client,
        shop,
        [
            change("customers", customer, name="Fatou Diop"),
            change(
                "sales",
                sale,
                customer_id=str(customer),
                total=100000,
                payment_method="mixed",
                sold_at=NOW,
            ),
            change("sale_payments", sale_id=str(sale), method="cash", amount=50000),
            change("sale_payments", sale_id=str(sale), method="wave", amount=30000),
            change("debts", customer_id=str(customer), sale_id=str(sale), amount_initial=20000),
        ],
    )
    r = await client.get(f"/receipts/{sale}/pdf", params={"shop_id": str(shop)})
    assert r.status_code == 200 and r.content.startswith(b"%PDF")


async def test_receipt_of_another_shop_is_not_found(
    client: httpx.AsyncClient, anon_client: httpx.AsyncClient
) -> None:
    shop = await onboard(client)
    sale = uuid.uuid4()
    await push(
        client, shop, [change("sales", sale, total=1000, payment_method="cash", sold_at=NOW)]
    )
    other = {"Authorization": f"Bearer {make_token()}"}
    await anon_client.post("/api/v1/me/bootstrap", headers=other)
    other_shop = uuid.uuid4()
    await anon_client.post(
        "/api/v1/shops",
        headers=other,
        json={"id": str(other_shop), "name": "X", "activity_type": "food"},
    )
    r = await anon_client.get(
        f"/api/v1/receipts/{sale}/pdf", headers=other, params={"shop_id": str(other_shop)}
    )
    assert r.status_code == 404
    r = await anon_client.get(
        f"/api/v1/receipts/{sale}/pdf", headers=other, params={"shop_id": str(shop)}
    )
    assert r.status_code == 404
