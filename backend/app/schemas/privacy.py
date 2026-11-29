"""Export et suppression du compte."""

from typing import Literal

from pydantic import BaseModel, ConfigDict


class DeleteAccountIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # Le commerçant tape « SUPPRIMER » : protège contre un appel accidentel.
    confirm: Literal["SUPPRIMER"]


class AccountDeleted(BaseModel):
    deleted: bool
    # Faux si la clé service_role n'est pas configurée : le compte de connexion reste,
    # mais il ne contient plus aucune donnée (une nouvelle connexion repart de zéro).
    auth_deleted: bool
