"""Erreurs normalisées : {"error": {"code", "message", "details"}}.

`code` est stable et sert à l'application pour afficher un message traduit (fr / wo).
`message` est en français simple, pour les journaux et la documentation.
"""

import logging
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger("app.errors")


class AppError(Exception):
    def __init__(
        self, status_code: int, code: str, message: str, details: dict[str, Any] | None = None
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.details = details or {}


def not_found(what: str = "ressource") -> AppError:
    return AppError(404, "not_found", f"{what.capitalize()} introuvable.")


def forbidden() -> AppError:
    return AppError(403, "forbidden", "Vous n'avez pas accès à cette ressource.")


def _body(code: str, message: str, details: Any = None) -> dict[str, Any]:
    return {"error": {"code": code, "message": message, "details": details or {}}}


HTTP_CODES = {
    400: ("bad_request", "Requête invalide."),
    401: ("unauthorized", "Connexion requise."),
    403: ("forbidden", "Accès refusé."),
    404: ("not_found", "Introuvable."),
    405: ("method_not_allowed", "Méthode non autorisée."),
    413: ("payload_too_large", "Envoi trop volumineux."),
    429: ("rate_limited", "Trop de demandes. Réessayez dans un instant."),
}


def install_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def app_error(_: Request, exc: AppError) -> JSONResponse:
        return JSONResponse(_body(exc.code, exc.message, exc.details), status_code=exc.status_code)

    @app.exception_handler(StarletteHTTPException)
    async def http_error(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        code, message = HTTP_CODES.get(exc.status_code, ("http_error", "Erreur."))
        return JSONResponse(_body(code, message), status_code=exc.status_code, headers=exc.headers)

    @app.exception_handler(RequestValidationError)
    async def validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
        fields = [
            {"field": ".".join(str(p) for p in err["loc"][1:]), "type": err["type"]}
            for err in exc.errors()
        ]
        return JSONResponse(
            _body(
                "validation_error",
                "Certaines informations ne sont pas valides.",
                {"fields": fields},
            ),
            status_code=422,
        )

    @app.exception_handler(Exception)
    async def unexpected_error(request: Request, exc: Exception) -> JSONResponse:
        logger.exception("unhandled_error", extra={"path": request.url.path})
        return JSONResponse(
            _body("internal_error", "Une erreur est survenue. Réessayez plus tard."),
            status_code=500,
        )
