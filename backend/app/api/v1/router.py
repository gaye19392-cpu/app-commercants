from fastapi import APIRouter

from app.api.v1 import (
    group_orders,
    hooks,
    marketplace,
    me,
    members,
    orders,
    payments,
    receipts,
    reports,
    shops,
    subscriptions,
    sync,
)

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(me.router)
api_router.include_router(subscriptions.router)
api_router.include_router(shops.router)
api_router.include_router(members.router)
api_router.include_router(orders.router)
api_router.include_router(sync.router)
api_router.include_router(reports.router)
api_router.include_router(receipts.router)
api_router.include_router(group_orders.router)
api_router.include_router(marketplace.router)
api_router.include_router(marketplace.photos)
api_router.include_router(payments.router)
api_router.include_router(hooks.router)
