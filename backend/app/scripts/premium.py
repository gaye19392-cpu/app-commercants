"""Activer le premium après un paiement reçu (Wave, Orange Money…).

    uv run python -m app.scripts.premium +221771234567 12 wave REF-DU-PAIEMENT

Le numéro est celui du compte (connexion par téléphone). Utilise DATABASE_URL.
"""

import asyncio
import sys

from sqlalchemy import select

from app.db.session import get_sessionmaker
from app.models import User
from app.services import subscriptions


async def main(phone: str, months: int, provider: str, reference: str) -> None:
    async with get_sessionmaker()() as session:
        user = await session.scalar(select(User).where(User.phone == phone))
        if user is None:
            raise SystemExit(f"Aucun compte avec le numéro {phone}")
        plan = await subscriptions.activate(session, user, months, provider, reference)
        await session.commit()
        print(f"Premium actif jusqu'au {plan.current_period_end:%d/%m/%Y}")


if __name__ == "__main__":
    if len(sys.argv) != 5:
        raise SystemExit(__doc__)
    asyncio.run(main(sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4]))
