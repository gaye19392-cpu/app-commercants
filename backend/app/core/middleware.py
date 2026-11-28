"""Middlewares ASGI : identifiant de requête, journal d'accès, corps compressés en gzip."""

import logging
import time
import uuid
import zlib

from starlette.datastructures import Headers, MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.logging import request_id_var

logger = logging.getLogger("app.access")


class RequestContextMiddleware:
    """Ajoute X-Request-ID et écrit une ligne de journal par requête (sans corps ni jeton)."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        incoming = Headers(scope=scope).get("x-request-id", "")
        request_id = incoming if 8 <= len(incoming) <= 64 else uuid.uuid4().hex
        token = request_id_var.set(request_id)
        start = time.perf_counter()
        status = 500

        async def send_wrapper(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                MutableHeaders(scope=message).append("X-Request-ID", request_id)
            await send(message)

        try:
            await self.app(scope, receive, send_wrapper)
        finally:
            logger.info(
                "request",
                extra={
                    "method": scope["method"],
                    "path": scope["path"],
                    "status": status,
                    "duration_ms": round((time.perf_counter() - start) * 1000, 1),
                },
            )
            request_id_var.reset(token)


class GzipRequestMiddleware:
    """Décompresse les corps envoyés avec « Content-Encoding: gzip » (économie de données).

    La taille décompressée est limitée pour se protéger des archives piégées.
    """

    def __init__(self, app: ASGIApp, max_bytes: int) -> None:
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        headers = Headers(scope=scope)
        if headers.get("content-encoding", "").lower() != "gzip":
            await self.app(scope, receive, send)
            return

        decompressor = zlib.decompressobj(16 + zlib.MAX_WBITS)
        body = bytearray()
        more = True
        while more:
            message = await receive()
            if message["type"] != "http.request":
                break
            chunk = message.get("body", b"")
            try:
                body += decompressor.decompress(chunk, self.max_bytes + 1 - len(body))
            except zlib.error:
                await _plain_error(send, 400, "bad_request", "Compression gzip invalide.")
                return
            if len(body) > self.max_bytes or decompressor.unconsumed_tail:
                await _plain_error(send, 413, "payload_too_large", "Envoi trop volumineux.")
                return
            more = message.get("more_body", False)

        new_headers = [
            (k, v) for k, v in scope["headers"] if k not in (b"content-encoding", b"content-length")
        ] + [(b"content-length", str(len(body)).encode())]
        new_scope = dict(scope, headers=new_headers)
        sent = False

        async def new_receive() -> Message:
            nonlocal sent
            if not sent:
                sent = True
                return {"type": "http.request", "body": bytes(body), "more_body": False}
            return await receive()

        await self.app(new_scope, new_receive, send)


async def _plain_error(send: Send, status: int, code: str, message: str) -> None:
    import json

    payload = json.dumps({"error": {"code": code, "message": message, "details": {}}}).encode()
    await send(
        {
            "type": "http.response.start",
            "status": status,
            "headers": [
                (b"content-type", b"application/json"),
                (b"content-length", str(len(payload)).encode()),
            ],
        }
    )
    await send({"type": "http.response.body", "body": payload})
