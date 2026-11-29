"""Pages légales publiques, exigées par Google Play et l'App Store : politique de
confidentialité et procédure de suppression du compte. Même contenu que dans l'application."""

from pathlib import Path
from typing import Any

from fastapi import APIRouter, Request
from fastapi.responses import HTMLResponse
from fastapi.templating import Jinja2Templates

from app.core.config import get_settings

templates = Jinja2Templates(directory=Path(__file__).parents[1] / "templates")
router = APIRouter(tags=["public"], include_in_schema=False)

UPDATED = "29 novembre 2026"

PRIVACY: list[dict[str, Any]] = [
    {
        "title": "Ce que nous gardons",
        "lines": [
            "Votre nom, votre numéro de téléphone ou votre e-mail (selon la connexion choisie), "
            "votre boutique (nom, activité, quartier, position arrondie à environ 500 m si vous "
            "la donnez), vos ventes, dépenses, dettes, clients, produits et tontines.",
        ],
    },
    {
        "title": "Pourquoi",
        "lines": [
            "Pour vous aider à gérer votre commerce, calculer vos chiffres et garder une copie "
            "de sécurité si vous perdez votre téléphone. Nous ne vendons pas vos données et "
            "nous n'affichons pas de publicité.",
        ],
    },
    {
        "title": "Les numéros de vos clients",
        "lines": [
            "Ils servent uniquement aux rappels de dettes, et un rappel SMS n'est envoyé que si "
            "le client a donné son accord.",
        ],
    },
    {
        "title": "Ce qui est partagé, et seulement avec votre accord",
        "points": [
            "Boutique en ligne : nom, activité, quartier, téléphone, produits et prix de vente "
            "(jamais les prix d'achat, les quantités, les ventes ni les dettes).",
            "Score de confiance : visible par une tierce personne seulement si vous activez le "
            "partage ; vous pouvez le retirer à tout moment.",
            "Achats groupés : le nom et le quartier de la boutique, visibles des autres "
            "commerçants participants.",
        ],
    },
    {
        "title": "Où sont les données",
        "lines": [
            "Sur votre téléphone, et sur nos serveurs (Supabase, base de données en Europe ; "
            "Render, serveur de l'application en Europe). Les échanges sont chiffrés (HTTPS). "
            "La session est conservée dans le coffre sécurisé du téléphone et l'application "
            "est protégée par un code secret.",
        ],
    },
    {
        "title": "Vos droits",
        "lines": [
            "Vous pouvez à tout moment voir, corriger, exporter (Plus › Exporter mes données) "
            "ou supprimer vos données (Plus › Supprimer mon compte). Ces droits s'exercent "
            "conformément à la loi sénégalaise n° 2008-12 sur la protection des données "
            "personnelles (Commission de Protection des Données Personnelles, CDP).",
        ],
    },
    {
        "title": "Durée de conservation",
        "lines": [
            "Tant que votre compte existe. À la suppression du compte, toutes vos données sont "
            "effacées immédiatement ; seule une ligne technique (date et identifiant interne, "
            "sans nom ni numéro) est gardée dans le journal de sécurité.",
        ],
    },
]

DELETION: list[dict[str, Any]] = [
    {
        "title": "Depuis l'application (le plus simple)",
        "points": [
            "Ouvrez l'application, puis l'onglet Plus.",
            "Facultatif : touchez « Exporter mes données » pour garder une copie.",
            "Touchez « Supprimer mon compte », tapez SUPPRIMER, puis confirmez.",
        ],
    },
    {
        "title": "Ce qui est supprimé",
        "lines": [
            "Votre compte de connexion, votre profil, vos boutiques et toutes leurs données "
            "(ventes, dépenses, dettes, clients, stock, reçus, tontines, scores, achats groupés). "
            "La suppression est immédiate et définitive.",
        ],
    },
    {
        "title": "Sans accès à l'application",
        "lines": [
            "Écrivez-nous depuis le numéro de téléphone ou l'adresse e-mail du compte en "
            "demandant la suppression : nous l'effectuons sous 30 jours au plus.",
        ],
    },
]


def _contact() -> list[str]:
    s = get_settings()
    out = []
    if s.support_whatsapp:
        out.append(f"WhatsApp : {s.support_whatsapp}")
    if s.support_email:
        out.append(f"E-mail : {s.support_email}")
    return out


@router.get("/confidentialite", response_class=HTMLResponse)
async def privacy_policy(request: Request) -> HTMLResponse:
    return templates.TemplateResponse(
        request,
        "legal.html",
        {
            "title": "Politique de confidentialité",
            "updated": UPDATED,
            "blocks": PRIVACY,
            "contact": _contact(),
        },
    )


@router.get("/suppression-compte", response_class=HTMLResponse)
async def account_deletion(request: Request) -> HTMLResponse:
    return templates.TemplateResponse(
        request,
        "legal.html",
        {
            "title": "Supprimer son compte",
            "updated": UPDATED,
            "blocks": DELETION,
            "contact": _contact(),
        },
    )
