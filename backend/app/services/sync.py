"""Synchronisation hors ligne : application des lots envoyés par le téléphone (push)
et envoi des changements du serveur (pull).

Règles (voir docs/architecture.md, section 4) :
- un lot (batch_id) n'est jamais appliqué deux fois ;
- chaque changement est appliqué dans un SAVEPOINT : une ligne invalide est refusée
  sans bloquer le reste du lot ;
- ventes, lignes de vente, parts de paiement, dépenses, paiements, clôtures de caisse :
  insertion seulement (immuables) ;
- autres tables : le dernier écrit gagne champ par champ, les conflits sont signalés ;
- stock et dettes : valeurs recalculées par le serveur, jamais recopiées du téléphone ;
- une boutique ne peut jamais référencer les données d'une autre boutique ;
- employés : le vendeur n'écrit que ses ventes, crédits, encaissements, clients, dépenses et
  clôtures (jamais d'annulation ni de suppression) ; il ne reçoit ni les coûts d'achat ni les
  fournisseurs. Le serveur note qui a fait chaque vente (sales.created_by).
"""

import uuid
from datetime import UTC, date, datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, ValidationError, create_model
from sqlalchemy import Table, and_, func, select, text, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.models import (
    SYNCED_MODELS,
    Customer,
    Debt,
    Payment,
    Product,
    SaleItem,
    Shop,
    ShopMember,
    SyncBatch,
)
from app.schemas.sync import Change, Conflict, PulledRow, PullOut, PushIn, PushOut, Rejected
from app.services import push as push_service
from app.services import subscriptions
from app.services.debts import compute_debt_state, today_in_dakar

TABLES: dict[str, Table] = {m.__tablename__: m.__table__ for m in SYNCED_MODELS}  # type: ignore[misc]
IMMUTABLE = {
    "sales",
    "sale_items",
    "sale_payments",
    "expenses",
    "payments",
    "cash_closings",
    "stock_movements",
    "supplier_purchases",
    "price_changes",
}

# Colonnes gérées uniquement par le serveur.
SERVER_COLUMNS = {
    "id",
    "shop_id",
    "server_seq",
    "updated_at",
    "version",
    "device_id",
    "deleted_at",
    "created_by",
}

# Vendeur : tables qu'il peut écrire (le reste est refusé, code forbidden_role).
SELLER_WRITABLE = {
    "sales",
    "sale_items",
    "sale_payments",
    "customers",
    "debts",
    "payments",
    "receipts",
    "reminders",
    "cash_closings",
    "expenses",
}
# Vendeur : tables qu'il ne reçoit pas, et coûts d'achat remplacés par 0.
SELLER_HIDDEN_TABLES = {
    "suppliers",
    "supplier_purchases",
    "stock_movements",
    # Historique des prix d'achat.
    "price_changes",
    # La tontine est l'affaire du patron, pas celle de la boutique.
    "tontines",
    "tontine_members",
    "contributions",
    # Devis, factures et messages groupés : patron et gérant.
    "invoices",
    "campaigns",
}
SELLER_MASKED: dict[str, dict[str, Any]] = {
    "products": {"buy_price": 0, "supplier_id": None},
    "sale_items": {"unit_cost": 0},
}
# Vendeur : colonnes qu'il ne peut ni fixer ni changer (ignorées s'il les envoie).
SELLER_READONLY = {
    "customers": {"credit_limit"},
}
# Colonnes calculées par le serveur : acceptées à la création seulement (ou jamais).
DERIVED_ON_UPDATE = {
    "products": {"stock_qty"},
    "debts": {"amount_remaining", "status"},
    # État d'un rappel SMS : écrit par le worker seulement (jamais « envoyé » par le téléphone).
    "reminders": {"status", "sent_at", "provider_ref"},
}
NOT_UPDATABLE = {"created_at", "debts.amount_initial", "debts.customer_id", "debts.sale_id"}


class ChangeRejectedError(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def _python_type(column: Any) -> Any:
    try:
        return column.type.python_type
    except NotImplementedError:
        return Any


def _build_validator(table: Table) -> type[BaseModel]:
    """Modèle Pydantic généré depuis les colonnes : convertit et vérifie les types reçus
    (texte ISO → datetime, texte → UUID, nombres entiers…)."""
    fields: dict[str, Any] = {
        col.name: (_python_type(col) | None, None)
        for col in table.columns
        if col.name not in SERVER_COLUMNS
    }
    if table.name == "products":
        fields["stock_delta"] = (int | None, None)
    return create_model(
        f"Sync_{table.name}",
        __config__=ConfigDict(extra="forbid", strict=False),
        **fields,
    )


VALIDATORS = {name: _build_validator(table) for name, table in TABLES.items()}

# Clés étrangères vers d'autres tables synchronisées : doivent appartenir à la même boutique.
SHOP_SCOPED_FKS: dict[str, list[tuple[str, Table]]] = {
    name: [
        (fk.parent.name, TABLES[fk.column.table.name])
        for fk in table.foreign_keys
        if fk.column.table.name in TABLES
    ]
    for name, table in TABLES.items()
}


def _clean(change: Change) -> dict[str, Any]:
    # Les colonnes gérées par le serveur (id, version, server_seq…) sont ignorées :
    # le téléphone peut envoyer la ligne complète telle qu'elle est dans SQLite.
    data = {k: v for k, v in change.data.items() if k not in SERVER_COLUMNS}
    try:
        parsed = VALIDATORS[change.table].model_validate(data)
    except ValidationError as exc:
        fields = ", ".join(sorted({str(e["loc"][0]) for e in exc.errors() if e["loc"]}))
        raise ChangeRejectedError("invalid_data", f"Données invalides : {fields}") from exc
    values = parsed.model_dump(exclude_unset=True)
    for key, value in values.items():
        if isinstance(value, datetime) and value.tzinfo is None:
            raise ChangeRejectedError(
                "invalid_data", f"Données invalides : {key} (fuseau horaire manquant)"
            )
    return values


async def _check_references(
    session: AsyncSession, table: str, shop_id: uuid.UUID, values: dict[str, Any]
) -> None:
    for column, target in SHOP_SCOPED_FKS[table]:
        ref = values.get(column)
        if ref is None:
            continue
        found = await session.scalar(
            select(target.c.id).where(target.c.id == ref, target.c.shop_id == shop_id)
        )
        if found is None:
            raise ChangeRejectedError(
                "unknown_reference", f"{column} : élément introuvable dans cette boutique."
            )


async def recompute_debt(session: AsyncSession, debt_id: uuid.UUID) -> None:
    """Reste à payer et statut, à partir des paiements (les paires annulées s'annulent)."""
    payments = Payment.__table__
    reversed_ids = select(payments.c.reverses_id).where(payments.c.reverses_id.is_not(None))
    paid = await session.scalar(
        select(func.coalesce(func.sum(payments.c.amount), 0)).where(
            payments.c.debt_id == debt_id,
            payments.c.reverses_id.is_(None),
            payments.c.id.not_in(reversed_ids),
        )
    )
    debt = (
        await session.execute(
            select(Debt.amount_initial, Debt.due_date).where(Debt.id == debt_id).with_for_update()
        )
    ).one()
    state = compute_debt_state(debt.amount_initial, int(paid or 0), debt.due_date, today_in_dakar())
    await session.execute(
        update(Debt)
        .where(Debt.id == debt_id)
        .values(amount_remaining=state.amount_remaining, status=state.status)
    )


async def _after_insert(
    session: AsyncSession, table: str, shop_id: uuid.UUID, values: dict[str, Any]
) -> None:
    """Effets de bord calculés par le serveur après une insertion."""
    if table == "sale_items" and values.get("product_id"):
        await session.execute(
            update(Product)
            .where(Product.id == values["product_id"], Product.shop_id == shop_id)
            .values(stock_qty=Product.stock_qty - values["qty"])
        )
    elif table == "stock_movements" and values.get("qty_delta"):
        # Perte, inventaire, réassort : ajouté au stock du serveur, jamais écrasé.
        await session.execute(
            update(Product)
            .where(Product.id == values["product_id"], Product.shop_id == shop_id)
            .values(stock_qty=Product.stock_qty + values["qty_delta"])
        )
    elif table == "sales" and values.get("reverses_id"):
        original = values["reverses_id"]
        # Annulation d'une vente : on remet les produits en stock…
        items = SaleItem.__table__
        restock = (
            select(items.c.product_id, func.sum(items.c.qty).label("qty"))
            .where(items.c.sale_id == original, items.c.product_id.is_not(None))
            .group_by(items.c.product_id)
            .subquery()
        )
        await session.execute(
            update(Product)
            .where(Product.id == restock.c.product_id, Product.shop_id == shop_id)
            .values(stock_qty=Product.stock_qty + restock.c.qty)
        )
        # … et la dette créée par cette vente à crédit disparaît si rien n'a été payé.
        payments = Payment.__table__
        await session.execute(
            update(Debt)
            .where(
                Debt.sale_id == original,
                Debt.shop_id == shop_id,
                Debt.deleted_at.is_(None),
                ~select(payments.c.id).where(payments.c.debt_id == Debt.id).exists(),
            )
            .values(deleted_at=func.now(), version=Debt.version + 1)
        )
    elif table == "payments":
        await recompute_debt(session, values["debt_id"])
    elif table == "reminders" and values.get("channel") == "whatsapp":
        await session.execute(
            update(Debt)
            .where(Debt.id == values["debt_id"])
            .values(last_reminder_at=values["sent_at"])
        )
    elif table == "debts":
        await recompute_debt(session, values["id"])


def _check_role(role: str, change: Change, loyalty_reward: int | None = None) -> None:
    """Le vendeur vend, fait crédit, encaisse et ferme la caisse ; il n'annule rien, ne
    supprime rien, ne fait pas de remise, ne touche ni aux produits, ni au stock, ni aux
    fournisseurs."""
    if role != "seller":
        return
    if (
        change.table not in SELLER_WRITABLE
        or change.op == "delete"
        or change.data.get("reverses_id")
    ):
        raise ChangeRejectedError(
            "forbidden_role", "Un vendeur ne peut pas faire cela : demandez au patron."
        )
    # Les promotions des produits s'appliquent toutes seules ; une remise sur la vente,
    # elle, est réservée au patron et au gérant. Seule exception : la récompense de la
    # carte de fidélité, jamais plus que le montant prévu par le patron.
    discount = change.data.get("discount") or 0
    if change.table == "sales" and discount > 0:
        reward_ok = (
            change.data.get("loyalty_reward") is True
            and loyalty_reward is not None
            and isinstance(discount, int)
            and discount <= loyalty_reward
        )
        if not reward_ok:
            raise ChangeRejectedError(
                "forbidden_role", "Seul le patron ou le gérant peut faire une remise."
            )


async def _apply_immutable(
    session: AsyncSession,
    change: Change,
    shop_id: uuid.UUID,
    device_id: str,
    *,
    user_id: uuid.UUID | None = None,
    role: str = "owner",
) -> None:
    if change.op == "delete":
        raise ChangeRejectedError(
            "immutable", "Une écriture financière ne se supprime pas : créez une annulation."
        )
    table = TABLES[change.table]
    values = _clean(change)
    await _check_references(session, change.table, shop_id, values)
    if change.table == "sales":
        values["created_by"] = user_id
    if change.table == "sale_items" and role == "seller":
        # Le vendeur ne connaît pas les prix d'achat : coût pris sur le produit du serveur.
        cost = None
        if values.get("product_id"):
            cost = await session.scalar(
                select(Product.buy_price).where(
                    Product.id == values["product_id"], Product.shop_id == shop_id
                )
            )
        values["unit_cost"] = cost or 0
    values |= {"id": change.id, "shop_id": shop_id, "device_id": device_id}
    inserted = await session.scalar(
        insert(table)
        .values(**values)
        .on_conflict_do_nothing(index_elements=["id"])
        .returning(table.c.id)
    )
    if inserted is None:
        owner = await session.scalar(select(table.c.shop_id).where(table.c.id == change.id))
        if owner != shop_id:
            raise ChangeRejectedError("id_conflict", "Identifiant déjà utilisé.")
        return  # déjà reçu : renvoi après coupure, rien à refaire
    await _after_insert(session, change.table, shop_id, values)


async def _apply_mutable(
    session: AsyncSession,
    change: Change,
    shop_id: uuid.UUID,
    device_id: str,
    created: list[uuid.UUID] | None = None,
    *,
    seller: bool = False,
) -> Conflict | None:
    table = TABLES[change.table]
    row = (
        await session.execute(select(table).where(table.c.id == change.id).with_for_update())
    ).one_or_none()

    if row is not None and row.shop_id != shop_id:
        raise ChangeRejectedError("id_conflict", "Identifiant déjà utilisé.")

    if change.op == "delete":
        if row is not None and row.deleted_at is None:
            await session.execute(
                update(table)
                .where(table.c.id == change.id)
                .values(deleted_at=func.now(), version=table.c.version + 1, device_id=device_id)
            )
        return None  # supprimer une ligne inconnue ou déjà supprimée : sans effet

    values = _clean(change)
    stock_delta = values.pop("stock_delta", None)
    if seller:
        for column in SELLER_READONLY.get(change.table, ()):
            values.pop(column, None)

    if row is None:
        await _check_references(session, change.table, shop_id, values)
        if change.table == "debts":
            values["amount_remaining"] = values.get("amount_initial", 0)
        if change.table == "reminders":
            if values.get("channel") == "sms":
                if not await subscriptions.shop_is_premium(session, shop_id):
                    raise ChangeRejectedError(
                        "premium_required", "Les rappels SMS font partie du premium."
                    )
                # Demandé depuis le téléphone (peut-être hors ligne) : le worker l'enverra.
                values.update(status="pending", sent_at=None, provider_ref=None)
            else:
                # Rappel WhatsApp : envoyé par le commerçant lui-même depuis son téléphone.
                values.update(status="sent", sent_at=values.get("sent_at") or datetime.now(UTC))
        if stock_delta and change.table == "products":
            values["stock_qty"] = values.get("stock_qty", 0) + stock_delta
        await session.execute(
            insert(table).values(
                **values, id=change.id, shop_id=shop_id, device_id=device_id, version=1
            )
        )
        await _after_insert(session, change.table, shop_id, values | {"id": change.id})
        if created is not None and change.table == "debts":
            created.append(change.id)
        return None

    if row.deleted_at is not None:
        raise ChangeRejectedError("deleted", "Cet élément a été supprimé sur un autre appareil.")

    changed = set(change.fields) if change.fields is not None else set(values)
    blocked = DERIVED_ON_UPDATE.get(change.table, set())
    updates = {
        k: v
        for k, v in values.items()
        if k in changed
        and k not in blocked
        and k not in NOT_UPDATABLE
        and f"{change.table}.{k}" not in NOT_UPDATABLE
    }
    await _check_references(session, change.table, shop_id, updates)

    conflict = None
    if change.base_version is not None and change.base_version < row.version:
        # Quelqu'un d'autre a modifié la ligne entre-temps : seuls les champs modifiés
        # par ce téléphone sont appliqués (dernier écrit gagne, champ par champ).
        conflict = Conflict(
            table=change.table, id=change.id, fields=sorted(updates), server_version=row.version
        )

    if updates:
        await session.execute(
            update(table)
            .where(table.c.id == change.id)
            .values(**updates, version=table.c.version + 1, device_id=device_id)
        )
    if stock_delta and change.table == "products":
        # Réassort / correction de stock : ajouté au stock du serveur (jamais écrasé),
        # pour ne rien perdre quand deux téléphones vendent en même temps.
        await session.execute(
            update(table)
            .where(table.c.id == change.id)
            .values(stock_qty=table.c.stock_qty + stock_delta)
        )
    if change.table == "debts" and "due_date" in updates:
        await recompute_debt(session, change.id)
    return conflict


def _money(amount: int) -> str:
    return f"{amount:,} F".replace(",", " ")


async def _notify_big_credits(
    session: AsyncSession, shop_id: uuid.UUID, user_id: uuid.UUID, debt_ids: list[uuid.UUID]
) -> None:
    """Un employé a fait crédit au-delà du plafond : notification au patron (envoyée après
    validation du lot). Le blocage, lui, se fait sur le téléphone de l'employé, hors ligne."""
    shop = await session.get(Shop, shop_id)
    if shop is None or not shop.credit_limit:
        return
    rows = (
        await session.execute(
            select(Debt.id, Debt.amount_initial, Debt.customer_id, Customer.name)
            .join(Customer, Customer.id == Debt.customer_id)
            .where(
                Debt.id.in_(debt_ids),
                Debt.shop_id == shop_id,
                Debt.deleted_at.is_(None),
                Debt.amount_initial > shop.credit_limit,
            )
        )
    ).all()
    if not rows:
        return
    employee = await session.scalar(
        select(ShopMember.name).where(ShopMember.shop_id == shop_id, ShopMember.user_id == user_id)
    )
    for debt_id, amount, customer_id, customer in rows:
        push_service.queue(
            session,
            shop.owner_id,
            push_service.PushMessage(
                title=f"Gros crédit · {shop.name}",
                body=(
                    f"{employee or 'Un employé'} a fait un crédit de {_money(amount)} "
                    f"à {customer} (plafond {_money(shop.credit_limit)})."
                ),
                data={
                    "type": "big_credit",
                    "customer_id": str(customer_id),
                    "debt_id": str(debt_id),
                    "shop_id": str(shop_id),
                },
            ),
        )


async def _lock_shop(session: AsyncSession, shop_id: uuid.UUID, *, shared: bool) -> None:
    """Verrou par boutique : un pull ne lit jamais au milieu d'un push de la même boutique,
    donc aucun changement n'est sauté par le curseur."""
    fn = "pg_advisory_xact_lock_shared" if shared else "pg_advisory_xact_lock"
    await session.execute(
        text(f"SELECT {fn}(hashtextextended(:key, 0))"), {"key": f"shop:{shop_id}"}
    )


async def push(
    session: AsyncSession,
    payload: PushIn,
    *,
    user_id: uuid.UUID | None = None,
    role: str = "owner",
) -> PushOut:
    previous = await session.get(SyncBatch, payload.batch_id)
    if previous is not None:
        if previous.shop_id != payload.shop_id:
            raise AppError(409, "id_conflict", "Identifiant de lot déjà utilisé.")
        return PushOut.model_validate(previous.result | {"replayed": True})

    await _lock_shop(session, payload.shop_id, shared=False)
    accepted: list[uuid.UUID] = []
    rejected: list[Rejected] = []
    conflicts: list[Conflict] = []
    new_debts: list[uuid.UUID] = []
    # Récompense de fidélité en vigueur : un vendeur peut l'accorder, sans la dépasser.
    loyalty_reward = (
        await session.scalar(select(Shop.loyalty_reward).where(Shop.id == payload.shop_id))
        if role == "seller"
        else None
    )

    for change in payload.changes:
        try:
            async with session.begin_nested():
                _check_role(role, change, loyalty_reward)
                if change.table in IMMUTABLE:
                    await _apply_immutable(
                        session,
                        change,
                        payload.shop_id,
                        payload.device_id,
                        user_id=user_id,
                        role=role,
                    )
                else:
                    conflict = await _apply_mutable(
                        session,
                        change,
                        payload.shop_id,
                        payload.device_id,
                        new_debts,
                        seller=role == "seller",
                    )
                    if conflict:
                        conflicts.append(conflict)
            accepted.append(change.id)
        except ChangeRejectedError as exc:
            rejected.append(
                Rejected(table=change.table, id=change.id, code=exc.code, message=exc.message)
            )
        except (IntegrityError, DBAPIError):
            rejected.append(
                Rejected(
                    table=change.table,
                    id=change.id,
                    code="invalid_data",
                    message="Données refusées par la base (valeur manquante ou invalide).",
                )
            )

    if role != "owner" and user_id is not None and new_debts:
        await _notify_big_credits(session, payload.shop_id, user_id, new_debts)

    result = PushOut(
        batch_id=payload.batch_id,
        accepted=accepted,
        rejected=rejected,
        conflicts=conflicts,
        replayed=False,
    )
    session.add(
        SyncBatch(
            batch_id=payload.batch_id,
            shop_id=payload.shop_id,
            device_id=payload.device_id,
            result=result.model_dump(mode="json", exclude={"replayed"}),
        )
    )
    try:
        await session.commit()
    except IntegrityError:
        # Le même lot est arrivé deux fois en même temps : on renvoie le résultat du premier.
        await session.rollback()
        stored = await session.get(SyncBatch, payload.batch_id)
        if stored is None or stored.shop_id != payload.shop_id:
            raise
        return PushOut.model_validate(stored.result | {"replayed": True})
    return result


def _jsonable(value: Any) -> Any:
    if isinstance(value, datetime):
        return value.astimezone(UTC).isoformat().replace("+00:00", "Z")
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, uuid.UUID):
        return str(value)
    return value


async def pull(
    session: AsyncSession, shop_id: uuid.UUID, cursor: int, limit: int, *, role: str = "owner"
) -> PullOut:
    await _lock_shop(session, shop_id, shared=True)
    rows: list[PulledRow] = []
    seller = role == "seller"
    for name, table in TABLES.items():
        if seller and name in SELLER_HIDDEN_TABLES:
            continue
        result = await session.execute(
            select(table)
            .where(and_(table.c.shop_id == shop_id, table.c.server_seq > cursor))
            .order_by(table.c.server_seq)
            .limit(limit + 1)
        )
        for row in result.mappings():
            data = {k: _jsonable(v) for k, v in row.items()}
            if seller:
                data.update(SELLER_MASKED.get(name, {}))
            rows.append(
                PulledRow(
                    table=name,
                    id=row["id"],
                    server_seq=row["server_seq"],
                    deleted=row["deleted_at"] is not None,
                    data=data,
                )
            )
    rows.sort(key=lambda r: r.server_seq)
    has_more = len(rows) > limit
    page = rows[:limit]
    await session.rollback()  # libère le verrou partagé
    return PullOut(
        changes=page,
        next_cursor=page[-1].server_seq if page else cursor,
        has_more=has_more,
        server_time=datetime.now(UTC),
    )
