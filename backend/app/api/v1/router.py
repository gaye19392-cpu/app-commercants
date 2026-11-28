from fastapi import APIRouter

from app.api.v1 import me, shops, sync

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(me.router)
api_router.include_router(shops.router)
api_router.include_router(sync.router)
