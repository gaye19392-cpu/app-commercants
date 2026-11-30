# Application de gestion pour les petits commerçants du Sénégal

Application mobile Android et iOS : ventes, dépenses, bénéfice, carnet de dettes, stock et reçus. Elle fonctionne sans internet, en français et en wolof.

**Stack** : React Native (Expo) · Python (FastAPI) · Supabase (PostgreSQL + PostGIS, connexion Google / Apple / téléphone, stockage) · SQLite hors ligne · Design Figma.

## Où en est le projet

| Phase | Contenu | État |
|---|---|---|
| 0 | Architecture, base de données, design system | ✅ terminée |
| 1 | Backend : connexion Supabase, synchronisation, socle | ✅ terminée |
| 2 | Application mobile : navigation, connexion, hors ligne, onboarding | ✅ terminée |
| 3 | Module 1 : ventes, dépenses, bénéfice | ✅ terminée |
| 4 | Module 2 : carnet de dettes | ✅ terminée |
| 5 | Modules 3 et 4 : stock, reçus PDF | ✅ terminée |
| 6 | Modules 5 et 6 : boutique en ligne, annuaire | ✅ terminée |
| 7 | Modules 7 et 8 : tontine, score de confiance | ✅ terminée |
| 8 | Modules 9, 10 et 11 : achats groupés, formations audio, badges et objectifs | ✅ terminée |
| 9 | Abonnement, export et suppression des données, audit de sécurité, préparation de la publication | ✅ terminée |
| 12 | Marketplace : annonces, photos, discussions, commandes à la livraison | ✅ terminé |
| + | Motion design : règles de mouvement, animations Lottie, projet After Effects, skills vidéo de Melvynx : [design/motion/README.md](design/motion/README.md) | ✅ |
| + | Traduction wolof des 797 textes (à faire relire) : [docs/wolof.md](docs/wolof.md) | ✅ première version |
| + | Notifications push (messages, commandes, paiements) : [docs/notifications.md](docs/notifications.md) | ✅ terminé |
| + | Paiement en ligne PayTech (Wave, Orange Money, Free Money, carte) : [docs/paiement.md](docs/paiement.md) | ✅ code prêt, clés PayTech à ajouter dans Render |
| + | Vrais SMS de connexion avec l'API SMS d'Orange (hook Supabase) : [docs/sms.md](docs/sms.md) | ✅ code prêt, clés Orange à ajouter dans Render |

**Mettre en ligne et tester sur un téléphone : [docs/deploiement.md](docs/deploiement.md).** Publier sur les stores : [docs/publication.md](docs/publication.md). Audit de sécurité : [docs/securite.md](docs/securite.md).

Le détail de l'architecture (schéma, synchronisation, connexion, écrans) est dans [docs/architecture.md](docs/architecture.md), et le contrat de l'API dans [docs/api.md](docs/api.md).

## Organisation

```
backend/   API FastAPI, modèles SQLAlchemy, migrations Alembic, tests
mobile/    application Expo (Android et iOS)
design/    tokens.json (couleurs, typographie, espacements) et captures Figma
docs/      documentation technique
```

## Lancer le backend

Prérequis : [uv](https://docs.astral.sh/uv/), Docker, un projet [Supabase](https://supabase.com) (gratuit).

1. Copiez la configuration et remplissez les valeurs de votre projet Supabase :

```bash
cp .env.example .env
```

```bash
cp .env backend/.env
```

2. Créez les tables : dans Supabase, ouvrez **SQL Editor**, collez le contenu de `supabase/schema_initial.sql` et cliquez sur **Run** (détails dans [supabase/README.md](supabase/README.md)). Les migrations suivantes s'appliqueront avec :

```bash
cd backend && uv sync && uv run alembic upgrade head
```

3. Lancez l'API (documentation sur http://localhost:8000/docs) :

```bash
docker compose up --build
```

## Lancer les tests du backend

Il faut une base PostgreSQL 16 avec PostGIS. Par exemple avec Docker :

```bash
docker run -d --name pg-test -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgis/postgis:16-3.4
```

```bash
cd backend && TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/commercants_test uv run pytest
```

## Lancer l'application mobile

Configuration de Google, Apple et du numéro de téléphone : [docs/connexion-google-apple.md](docs/connexion-google-apple.md).

```bash
cd mobile && npm install && cp .env.example .env
```

```bash
npx eas-cli@latest build --profile development --platform android
```

Puis, une fois l'APK installé sur le téléphone :

```bash
npx expo start --dev-client
```

Tests et vérifications de l'application :

```bash
cd mobile && npm run typecheck && npx eslint . && npx jest
```

## Design system

Les couleurs et tailles viennent de Figma et sont écrites une seule fois dans `design/tokens.json`. Après une modification, régénérez le fichier utilisé par l'application :

```bash
cd mobile && npm install && npm run tokens
```

Après une modification de `mobile/src/db/schema.ts`, régénérez les migrations SQLite :

```bash
cd mobile && npm run db:generate
```

## Règles importantes

- Les montants sont des entiers en FCFA.
- Une vente, une dépense ou un paiement ne se modifie jamais : « Annuler » crée une écriture d'annulation.
- L'application mobile ne lit jamais la base directement : tout passe par l'API.
- Aucun secret dans le dépôt : `.env` est ignoré par git, seule `.env.example` est versionnée.
