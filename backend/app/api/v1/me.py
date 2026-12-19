"""Profil de l'utilisateur connecté : création à la première connexion, préférences,
consentement, appareils."""

from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Response
from fastapi.responses import JSONResponse
from sqlalchemy import func
from sqlalchemy.dialects.postgresql import insert

from app.api.deps import ClaimsDep, CurrentUser, SessionDep
from app.core.config import get_settings
from app.core.errors import AppError
from app.core.rate_limit import rate_limit_user
from app.models import Device
from app.schemas.account import (
    BootstrapOut,
    ConsentIn,
    DeviceIn,
    DeviceOut,
    UserOut,
    UserUpdate,
)
from app.schemas.privacy import AccountDeleted, DeleteAccountIn
from app.services import accounts, privacy

router = APIRouter(
    prefix="/me",
    tags=["profil"],
    dependencies=[Depends(rate_limit_user(get_settings().rate_limit_default, "default"))],
)


@router.post(
    "/bootstrap",
    response_model=BootstrapOut,
    summary="À appeler après chaque connexion (Google, Apple ou téléphone)",
)
async def bootstrap(claims: ClaimsDep, session: SessionDep, response: Response) -> BootstrapOut:
    user, created = await accounts.bootstrap_user(session, claims)
    shops = await accounts.list_shops(session, user)
    out = BootstrapOut(
        user=accounts.user_out(user),
        shops=await accounts.shops_out(session, shops, user),
        created=created,
        consent_version=get_settings().consent_version,
    )
    await session.commit()
    response.status_code = 201 if created else 200
    return out


@router.get("", response_model=UserOut, summary="Mon profil")
async def get_me(user: CurrentUser) -> UserOut:
    return accounts.user_out(user)


@router.patch("", response_model=UserOut, summary="Modifier langue, mode d'usage, difficulté, nom")
async def update_me(data: UserUpdate, user: CurrentUser, session: SessionDep) -> UserOut:
    for key, value in data.model_dump(exclude_unset=True).items():
        if value is None and key in ("language", "usage_mode"):
            continue
        setattr(user, key, value)
    await session.commit()
    return accounts.user_out(user)


@router.post("/consent", response_model=UserOut, summary="Accepter la politique de confidentialité")
async def give_consent(data: ConsentIn, user: CurrentUser, session: SessionDep) -> UserOut:
    current = get_settings().consent_version
    if data.version != current:
        raise AppError(
            409,
            "consent_outdated",
            "La politique de confidentialité a changé : relisez-la.",
            {"current_version": current},
        )
    user.consent_version = current
    user.consent_at = datetime.now(UTC)
    await accounts.audit(session, user.id, "consent_given", version=current)
    await session.commit()
    return accounts.user_out(user)


@router.put("/devices", response_model=DeviceOut, summary="Enregistrer ce téléphone")
async def register_device(data: DeviceIn, user: CurrentUser, session: SessionDep) -> DeviceOut:
    now = datetime.now(UTC)
    values = data.model_dump() | {"user_id": user.id, "last_seen_at": now}
    base = insert(Device).values(**values)
    stmt = base.on_conflict_do_update(
        index_elements=[Device.id],
        set_={
            "platform": base.excluded.platform,
            "app_version": base.excluded.app_version,
            # Sans jeton dans la requête, on garde celui déjà connu.
            "push_token": func.coalesce(base.excluded.push_token, Device.push_token),
            "last_seen_at": now,
        },
        where=Device.user_id == user.id,  # un appareil ne change jamais de propriétaire
    ).returning(Device)
    device = await session.scalar(stmt)
    if device is None:
        raise AppError(409, "id_conflict", "Cet identifiant d'appareil est déjà utilisé.")
    await session.commit()
    return DeviceOut.model_validate(device)


@router.get("/export", summary="Exporter toutes mes données (JSON)")
async def export_my_data(user: CurrentUser, session: SessionDep) -> JSONResponse:
    data = await privacy.export_user(session, user)
    await session.commit()
    day = datetime.now(UTC).date().isoformat()
    return JSONResponse(
        data,
        headers={"Content-Disposition": f'attachment; filename="mon-commerce-{day}.json"'},
    )


@router.delete("", response_model=AccountDeleted, summary="Supprimer mon compte et mes données")
async def delete_my_account(
    data: DeleteAccountIn, user: CurrentUser, session: SessionDep
) -> AccountDeleted:
    auth_deleted = await privacy.delete_user(session, user)
    return AccountDeleted(deleted=True, auth_deleted=auth_deleted)
