# Phase 0 : architecture, base de données et design system

Ce document décrit les choix techniques, le schéma de données, la synchronisation hors ligne, la connexion et l'inventaire des écrans Figma. Il sert de référence pour toutes les phases suivantes et pour la partie « conception » du mémoire.

## 1. Arborescence du dépôt

```
app-commercants/
├── backend/                     API Python (FastAPI)
│   ├── app/
│   │   ├── core/config.py       configuration (.env)
│   │   ├── db/base.py           base SQLAlchemy, colonnes de synchronisation
│   │   ├── models/              27 tables (account, commerce, community, enums)
│   │   └── main.py              application FastAPI (santé uniquement en Phase 0)
│   ├── alembic/versions/        migrations 0001 → 0003
│   ├── tests/                   tests pytest (base réelle PostgreSQL)
│   ├── Dockerfile
│   └── pyproject.toml           dépendances figées par uv.lock
├── mobile/                      application Expo (complète en Phase 2)
│   ├── src/db/schema.ts         schéma SQLite local (Drizzle)
│   ├── src/db/migrations/       migrations SQLite générées (drizzle-kit)
│   ├── src/theme/tokens.ts      tokens générés depuis design/tokens.json
│   └── scripts/build-tokens.ts  générateur de tokens
├── design/
│   ├── tokens.json              source unique des couleurs, typographies, espacements
│   └── figma/                   captures des maquettes Figma
├── supabase/schema_initial.sql  script complet à coller dans le SQL Editor de Supabase
├── docs/architecture.md         ce document
├── docker-compose.yml           api + redis + worker (la base et le stockage sont chez Supabase)
├── .env.example
└── .github/workflows/ci.yml     lint, typage, migrations et tests à chaque push
```

## 2. Choix techniques justifiés

| Choix | Pourquoi (lien avec l'enquête) |
|---|---|
| **React Native + Expo** | Un seul code pour Android et iOS ; mises à jour par EAS ; adapté aux téléphones d'entrée de gamme (Q17). |
| **SQLite local + synchronisation** | Internet irrégulier et données mobiles chères (Q19, Q30) : tout fonctionne hors ligne, l'envoi se fait plus tard par petits lots compressés. |
| **Supabase (PostgreSQL 16 + Auth + Storage)** | PostgreSQL standard (SQLAlchemy et Alembic inchangés), PostGIS pour l'annuaire, connexion Google / Apple / téléphone prête à l'emploi, offre gratuite suffisante pour le prototype. |
| **FastAPI** | Typage strict avec Pydantic, documentation Swagger automatique, async. Toute la logique métier et les contrôles d'accès sont côté serveur. |
| **Le mobile ne lit jamais la base directement** | RLS activée sans aucune politique : même si la clé publique `anon` fuit, aucune donnée n'est accessible. Tout passe par FastAPI. |
| **Montants en entiers (FCFA)** | Le franc CFA n'a pas de centimes : aucune erreur d'arrondi. |
| **Écritures financières immuables** | Une vente ou un paiement ne se modifie jamais : « Annuler » crée une écriture d'annulation. Historique fiable pour le score de confiance (Q25, Q26). |
| **Figma → tokens.json → code** | Une seule source pour les couleurs et tailles : ce qui est dans Figma est ce qui est codé. |

## 3. Schéma de la base de données

Toutes les tables synchronisées ont les colonnes : `id` (UUID créé sur le téléphone), `shop_id`, `created_at`, `updated_at`, `deleted_at` (suppression logique), `version`, `device_id`, `server_seq` (ordre dans le flux de synchronisation).

```mermaid
erDiagram
    users ||--o{ shops : "possède"
    users ||--o{ devices : "utilise"
    users ||--o{ subscriptions : "souscrit"
    users ||--o{ notifications : "reçoit"
    users ||--o{ training_progress : "écoute"
    shops ||--o{ products : ""
    shops ||--o{ customers : ""
    shops ||--o{ sales : ""
    shops ||--o{ expenses : ""
    shops ||--o{ debts : ""
    shops ||--o{ trust_scores : ""
    shops ||--o{ tontines : ""
    shops ||--o{ goals : ""
    shops ||--o{ shop_badges : ""
    shops ||--o{ group_orders : "organise"
    customers ||--o{ sales : "achète"
    customers ||--o{ debts : "doit"
    sales ||--|{ sale_items : "contient"
    sales ||--o| receipts : "reçu"
    sales ||--o| debts : "à crédit"
    sales ||--o| sales : "annule (reverses_id)"
    products ||--o{ sale_items : "vendu"
    debts ||--o{ payments : "remboursée par"
    debts ||--o{ reminders : "rappels"
    tontines ||--o{ tontine_members : ""
    tontine_members ||--o{ contributions : "cotise"
    group_orders ||--o{ group_order_participants : ""
    badges ||--o{ shop_badges : ""
    trainings ||--o{ training_progress : ""

    users {
        uuid id PK
        uuid auth_user_id UK
        string phone UK
        string language
        string usage_mode
        string main_difficulty
        timestamptz consent_at
    }
    shops {
        uuid id PK
        uuid owner_id FK
        string name
        string activity_type
        geography location
        bool is_public
        string slug UK
    }
    products {
        uuid id PK
        bigint buy_price
        bigint sell_price
        int stock_qty
        int low_stock_threshold
    }
    customers {
        uuid id PK
        string name
        string phone
        bool sms_consent
    }
    sales {
        uuid id PK
        bigint total
        string payment_method
        timestamptz sold_at
        uuid reverses_id FK
    }
    sale_items {
        uuid id PK
        uuid sale_id FK
        string label
        int qty
        bigint unit_price
        bigint unit_cost
    }
    expenses {
        uuid id PK
        bigint amount
        string category
        string wallet
        timestamptz spent_at
    }
    debts {
        uuid id PK
        uuid customer_id FK
        bigint amount_initial
        bigint amount_remaining
        date due_date
        string status
    }
    payments {
        uuid id PK
        uuid debt_id FK
        bigint amount
        string method
        timestamptz paid_at
    }
```

**Tables par module**

| Module | Tables |
|---|---|
| Compte, boutique | `users`, `shops`, `devices`, `subscriptions`, `notifications`, `audit_log` |
| 1. Ventes, dépenses, bénéfice | `sales`, `sale_items`, `expenses` |
| 2. Carnet de dettes | `customers`, `debts`, `payments`, `reminders` |
| 3. Stock | `products` |
| 4. Reçus | `receipts` |
| 5-6. Boutique en ligne, annuaire | colonnes `shops.is_public`, `shops.slug`, `shops.location` (PostGIS) |
| 7. Tontine | `tontines`, `tontine_members`, `contributions` |
| 8. Score de confiance | `trust_scores` |
| 9. Achats groupés | `group_orders`, `group_order_participants` |
| 10. Formations audio | `trainings`, `training_progress` |
| 11. Badges et objectifs | `badges`, `shop_badges`, `goals` |
| Synchronisation | `sync_batches` (+ séquence `sync_seq`) |

**Règles appliquées par la base elle-même (testées)**

- Contraintes CHECK sur toutes les valeurs (moyens de paiement, statuts, catégories, montants positifs, téléphone au format +221…).
- Trigger `forbid_financial_update` : tout UPDATE sur `sales`, `sale_items`, `expenses`, `payments` est refusé (sauf la mise à NULL d'une clé étrangère par cascade).
- Trigger `bump_sync_seq` : chaque modification reçoit un nouveau numéro de séquence et un nouvel `updated_at`.
- RLS activée sur toutes les tables, droits retirés aux rôles Supabase `anon` et `authenticated`.

**Calcul du bénéfice (pour la Phase 3)**

`bénéfice = Σ ventes (hors paires annulées) − Σ dépenses du portefeuille « commerce » (hors paires annulées)`. Les dépenses « maison » sont affichées à part (« Argent de la maison ce mois »). Les ventes à crédit comptent dans les ventes du jour ; le total à recouvrer est affiché séparément.

## 4. Synchronisation hors ligne

```mermaid
sequenceDiagram
    autonumber
    participant UI as Écran
    participant DB as SQLite (téléphone)
    participant OB as outbox
    participant API as FastAPI
    participant PG as PostgreSQL (Supabase)
    UI->>DB: Enregistrer la vente (transaction locale)
    DB->>OB: + 1 ligne par changement
    UI-->>UI: « Enregistré sur le téléphone »
    Note over OB,API: Dès que le réseau revient (ou en Wi-Fi seulement si l'option est activée)
    OB->>API: POST /sync/push {batch_id, device_id, changes[≤ 200]} (gzip)
    API->>PG: batch_id déjà connu ? → renvoie le résultat enregistré
    API->>PG: Applique les changements (une transaction)
    API-->>OB: {accepted, rejected[], conflicts[]}
    OB->>OB: Supprime les lignes acceptées
    DB->>API: GET /sync/pull?cursor=N
    API->>PG: Lignes de la boutique avec server_seq > N (par lots)
    API-->>DB: {changes[], next_cursor, has_more}
    DB->>DB: Applique, enregistre next_cursor
    UI-->>UI: « Synchronisé »
```

**Règles**

1. **Écriture locale d'abord** : chaque action écrit dans SQLite et dans `outbox` dans la même transaction. L'écran ne dépend jamais du réseau.
2. **Idempotence** : chaque lot a un `batch_id`. S'il est renvoyé après une coupure, le serveur répond le résultat déjà enregistré dans `sync_batches` sans rien réappliquer.
3. **Insertion idempotente** : un `upsert` dont l'`id` existe déjà avec la même version est ignoré.
4. **Conflits sur les données modifiables** (produits, clients, dettes) : le dernier écrit gagne **champ par champ**. Le téléphone envoie `base_version` ; si le serveur a une version plus récente, seuls les champs réellement modifiés par le téléphone sont appliqués, et le conflit est signalé dans la réponse.
5. **Écritures financières** : jamais de conflit possible, elles ne sont qu'insérées. Une correction est une nouvelle écriture d'annulation.
6. **Stock** : le serveur recalcule `stock_qty` à partir des ventes reçues (il ne prend pas la valeur du téléphone), pour ne rien perdre si deux téléphones vendent en même temps hors ligne. Un stock négatif est affiché, jamais bloquant.
7. **Dettes** : `amount_remaining` et `status` sont recalculés à partir des paiements, sur le téléphone et sur le serveur, avec la même fonction testée.
8. **Pull par curseur** : `server_seq` vient d'une séquence globale ; le curseur est le plus grand `server_seq` reçu. Lots de 500 lignes, reprise possible à tout moment.
9. **Économie de données** : corps gzip, lots courts, photos envoyées séparément et compressées (≤ 200 Ko), option « Synchroniser en Wi-Fi seulement ».
10. **Indicateur** (composant `SyncStatus` des maquettes) : « Enregistré sur le téléphone » (outbox non vide, hors ligne), « En attente » (envoi en cours), « Synchronisé » (outbox vide).

## 5. Connexion (Google, Apple, téléphone)

```mermaid
sequenceDiagram
    autonumber
    participant U as Commerçant
    participant App as App Expo
    participant P as Google / Apple / SMS
    participant SA as Supabase Auth
    participant API as FastAPI
    U->>App: Touche « Continuer avec Google » (ou Apple, ou numéro)
    alt Google ou Apple
        App->>P: Connexion native (nonce pour Apple)
        P-->>App: idToken
        App->>SA: signInWithIdToken(provider, idToken, nonce)
    else Numéro de téléphone
        App->>SA: signInWithOtp(+221…)
        SA->>U: SMS avec code à 6 chiffres
        U->>App: Saisit le code
        App->>SA: verifyOtp(code)
    end
    SA-->>App: session (access token court + refresh token)
    App->>App: Session dans expo-secure-store
    App->>API: POST /api/v1/me/bootstrap (Authorization: Bearer)
    API->>API: Vérifie le JWT avec le JWKS Supabase (iss, aud, exp)
    API-->>App: Profil users (créé à la première connexion)
    U->>App: Crée son code secret (PIN) + empreinte
    Note over App: Le PIN verrouille l'app sur ce téléphone.<br/>Il permet de rouvrir l'app hors ligne.
```

## 6. Design system (depuis Figma)

Les couleurs relevées sur les captures Figma correspondent exactement à la palette du Prompt Figma : elles sont dans `design/tokens.json` (modes clair et sombre) et générées dans `mobile/src/theme/tokens.ts` avec `npm run tokens`.

| Élément | Valeur |
|---|---|
| Vert principal | `#1B7F4C` (sombre : `#3FB57A`) |
| Orange d'accent | `#E8870E` fond / `#A85A06` texte |
| Fond des écrans | `#FBF8F3` crème |
| Cartes | `#FFFFFF`, rayon 16, ombre douce |
| Police | Inter (400, 500, 600, 700) |
| Montants | 40 px gras (bénéfice, total des dettes), 28 px sur les cartes |
| Zones tactiles | 48 px minimum, tuiles d'action 88 px, touches du pavé 64 px |

**Composants** (mêmes noms dans Figma et dans le code, Phase 2) : `Button`, `BigActionButton`, `SocialLoginButton`, `Card`, `AmountInput`, `NumPad`, `PinPad`, `ListItem`, `Badge`, `EmptyState`, `ProgressRing`, `Toast`, `BottomSheet`, `SyncStatus`, `VoiceButton`, `TabBar`, `TopBar`, `SegmentedControl`, `ChoiceCard`.

## 7. Inventaire des écrans Figma → routes Expo Router

| Écran Figma | Route | Phase |
|---|---|---|
| 01 Choix de la langue | `/(onboarding)/language` | 2 |
| 02 Connexion | `/(onboarding)/sign-in` | 2 |
| 03A Votre numéro · 03B Code SMS | `/(onboarding)/phone`, `/(onboarding)/otp` | 2 |
| 04A Code secret · 04B Confirmer | `/(onboarding)/pin` | 2 |
| 05 Mode d'utilisation | `/(onboarding)/usage-mode` | 2 |
| 06 Votre priorité | `/(onboarding)/difficulty` | 2 |
| 07A-C Tutoriel | `/(onboarding)/tutorial` | 2 |
| 08 Votre boutique | `/(onboarding)/shop` | 2 |
| 09 Accueil | `/(tabs)/index` | 2-3 |
| 10-11 Nouvelle vente (montant / produit) | `/sale/new` | 3 |
| 12 Nouvelle dépense | `/expense/new` | 3 |
| 13 Mes chiffres | `/(tabs)/sales` | 3 |
| 14 Dettes (+ état vide) | `/(tabs)/debts` | 4 |
| 15 Fiche client | `/customer/[id]` | 4 |
| 16 Paiement reçu · Dette soldée | `/debt/[id]/payment` | 4 |
| 17 Stock · 18 Nouveau produit | `/(tabs)/stock`, `/product/new` | 5 |
| 19 Reçu | `/receipt/[saleId]` | 5 |
| 20 Plus et réglages | `/(tabs)/more` | 2 |

**À compléter dans Figma avant la Phase 5** : écrans 17 (Stock) et 18 (Nouveau produit), absents des captures. En attendant, ils seront codés à partir des composants existants (cartes produit de l'écran 11).

**Marketplace (6 écrans dessinés)** : reportée après le MVP (décision du 28/11/2026), elle deviendra le **module 12**, accessible depuis l'onglet « Plus ». L'onglet du bas « Stock » reste la gestion du stock. Les tables nécessaires (annonces, conversations, commandes) seront ajoutées par une migration dédiée à ce moment-là.

## 8. Limites connues de la Phase 0

- Aucun module métier n'est codé (conforme au découpage) : seule la route `/health` répond.
- Les migrations ont été testées sur PostgreSQL 16 + PostGIS en local et sur une base qui reproduit Supabase (schéma `extensions`, rôles `anon` et `authenticated`). L'installation sur le vrai projet se fait avec `supabase/schema_initial.sql`.
- Les libellés wolof sont encore des « [wolof] » provisoires, à faire valider par un locuteur natif.
- Le schéma de la Marketplace n'est pas encore conçu.

## 9. Phase 2 : choix et écarts assumés

| Sujet | Décision |
|---|---|
| **iOS minimum** | **16.4** et non 15 : c'est le minimum imposé par Expo SDK 58. Android reste à 8.0 (API 26). |
| **TanStack Query** | Non utilisé. L'application lit ses données dans SQLite (`useLiveQuery` de Drizzle, mis à jour en direct) et le serveur n'est joint que par la synchronisation. Un cache de requêtes serveur n'apporterait rien et alourdirait l'application. |
| **Code secret** | Dérivé avec **scrypt** (N = 2¹⁴), et non argon2 : argon2 en JavaScript pur est trop lent sur un téléphone d'entrée de gamme. Il reste dans le Keychain ou le Keystore et ne quitte jamais le téléphone. Après 5 erreurs, attente croissante. |
| **Session** | Session Supabase chiffrée dans le Keychain ou le Keystore, découpée en morceaux de moins de 2 Ko (limite de SecureStore). |
| **Voix** | Synthèse vocale du téléphone en français (`expo-speech`). Le wolof n'existe dans aucune synthèse vocale : un fournisseur « enregistrements audio » viendra le remplacer, l'interface `VoiceProvider` est prête. |
| **Wolof** | `wo.json` contient toutes les clés, vides. Le français s'affiche tant qu'une traduction manque. `npm run i18n:check -- --list` liste les 171 textes à faire traduire par un locuteur natif. |
| **Illustrations** | Découpées dans les captures Figma, en basse résolution. À remplacer par des exports Figma en 2x ou 3x dans `mobile/assets/illustrations/`, sous les mêmes noms. |
| **Écrans 17-18 et modules 1 à 4** | Les tuiles de l'accueil mènent à un écran « Bientôt » ; les vrais écrans arrivent en Phases 3 à 5. L'accueil lit déjà les vraies données locales (ventes, dépenses, dettes, stock). |
| **Mode démonstration** | `EXPO_PUBLIC_DEMO=1` : données d'exemple des maquettes, sans compte ni réseau. Activé dans les profils EAS `development` et `preview`, jamais en `production`. |

## 10. Phase 3 : module 1 (ventes, dépenses, bénéfice)

| Sujet | Décision |
|---|---|
| **Vente en 2 touches** | Taper le montant, puis « Enregistrer la vente ». Le moyen de paiement reste sur Espèces par défaut. Le montant se remet à zéro pour la vente suivante. |
| **Annuler** | Le bandeau « ✓ Vente enregistrée · Annuler » reste 8 secondes. Annuler crée une écriture d'annulation (`reverses_id`) et remet le stock. L'original n'est jamais modifié. |
| **Stock local** | Il baisse tout de suite sur le téléphone. Le serveur refait le calcul lui-même et c'est sa valeur qui revient à la synchronisation (deux téléphones peuvent vendre en même temps). Une vente au-delà du stock connu n'est jamais bloquée. |
| **Vente à crédit** | La pastille « Crédit » ouvre le parcours de vente à crédit, qui demande le client : c'est le module 2 (Phase 4). |
| **Bénéfice** | Calculé hors ligne sur le téléphone, avec la même règle que `GET /reports/summary`. Les deux calculs sont testés sur le même exemple que la maquette (42 000 − 23 500 = 18 500 F). |
| **Graphique** | Barres dessinées avec de simples `View`, sans bibliothèque de graphiques : plus léger pour les téléphones d'entrée de gamme, et lisible par les lecteurs d'écran (résumé texte). |
| **Tests sur une vraie base** | Les écritures (vente, lignes, stock, annulation, outbox) sont testées sur SQLite réel (better-sqlite3 + les mêmes migrations Drizzle que sur le téléphone). |

## 11. Phase 4 : module 2 (carnet de dettes)

| Sujet | Décision |
|---|---|
| **Un client par ligne** | La liste (maquette 14) regroupe les dettes par client : total dû, prochaine échéance, pire statut (en retard > partiel > en cours > payé). Le total à recouvrer est réparti en « en retard », « cette semaine » et « plus tard ». |
| **Vente à crédit** | Elle se fait en 3 étapes maximum : le client (existant ou nouveau), puis le montant, puis l'échéance (1 semaine, 2 semaines, 1 mois, ou pas de date). La vente « credit » et la dette sont écrites dans une seule transaction. La pastille « Crédit » de la nouvelle vente garde le montant déjà tapé. |
| **Paiement reçu** | Un paiement est réparti sur les dettes du client, l'échéance la plus ancienne d'abord. Il ne dépasse jamais le reste à payer. Un bouton « Annuler » permet de revenir en arrière. |
| **Calcul des montants** | Le reste à payer et le statut sont recalculés sur le téléphone et sur le serveur, avec la même règle (mêmes cas de test des deux côtés). Ces champs ne sont jamais envoyés par le téléphone. |
| **En retard** | Chaque nuit, le worker passe en « late » les dettes dont l'échéance est dépassée. Le téléphone fait la même chose à l'ouverture de l'onglet Dettes, même sans réseau. |
| **Rappel WhatsApp** | Il ouvre WhatsApp (`wa.me`) avec le message prérempli, envoyé par le commerçant lui-même. Il est noté dans l'historique. |
| **Rappel SMS** | Il est envoyé par le serveur (worker ARQ), seulement si le client a donné son accord, et jamais entre 21 h et 8 h. Les rappels automatiques partent à 9 h 30, au plus un tous les 3 jours par dette. Un SMS demandé hors ligne part dès la synchronisation. Le fournisseur de SMS est interchangeable : `log` (rien n'est envoyé, utile en démonstration), `twilio` ou `orange` (API SMS d'Orange, utilisée en production). Les codes de connexion passent par le même fournisseur grâce au hook « Send SMS » de Supabase (`POST /api/v1/hooks/send-sms`, signé), voir [sms.md](sms.md). |
| **Consentement du client** | Accord explicite (interrupteur, avec « Demandez-lui son accord »), daté et retirable à tout moment. Sans accord, le rappel est marqué `skipped_no_consent` et rien n'est envoyé. |
| **Texte du rappel** | « Bonjour {client}, c'est {boutique}. Petit rappel : il reste {montant} F à payer. Merci et bonne journée ! ». Le même texte est utilisé pour WhatsApp et pour le SMS. Une version wolof sera à ajouter après validation par un locuteur natif. |

## 12. Phase 5 : modules 3 et 4 (stock, reçus)

| Sujet | Décision |
|---|---|
| **Écrans 17 et 18** | Ils n'existaient pas dans Figma : ils ont été conçus directement avec le design system (mêmes couleurs, cartes, boutons, pas de nouveau composant). |
| **Liste du stock** | Les produits épuisés et bientôt épuisés passent en premier. Chaque ligne affiche une barre de niveau (vert, orange ou rouge, toujours avec un texte), la marge par unité (« Je gagne 150 F par unité ») et la valeur totale du stock au prix d'achat. |
| **Réassort** | Les boutons +5, +10 et +24 (ou −) envoient un `stock_delta` que le serveur ajoute à son propre stock. Le stock n'est jamais écrasé, même si deux téléphones vendent en même temps. |
| **Photos** | Recadrées en carré, réduites à 600 px en JPEG 60 % (environ 50 à 120 Ko), et gardées dans le dossier de l'application. **Elles ne sont pas encore envoyées au serveur** : la colonne `local_photo_uri` ne quitte jamais le téléphone. L'envoi vers Supabase Storage est prévu dans une phase suivante. |
| **Numéro de reçu** | Attribué sur le téléphone, même hors ligne (0001, 0002… par boutique), avec un seul reçu par vente. Deux téléphones de la même boutique hors ligne pourraient attribuer le même numéro : le reçu reste valable, car il est identifié par sa vente. |
| **Partage du reçu** | WhatsApp (`wa.me`, au client s'il a un numéro), SMS (`sms:`), ou PDF : imprimé sur le téléphone avec `expo-print` (HTML), puis partagé avec `expo-sharing`. Tout fonctionne sans internet. |
| **PDF serveur** | ReportLab (Python pur, rien à installer dans l'image Docker). Même contenu que le reçu du téléphone. |

## 13. Phase 6 : modules 5 et 6 (boutique en ligne, annuaire)

| Sujet | Décision |
|---|---|
| **Consentement** | Rien n'est public par défaut. L'interrupteur « Boutique visible par tous » liste ce qui sera montré et ce qui ne le sera jamais. Il se règle depuis l'application (nécessite internet). |
| **Page publique** | Elle est produite par le serveur (Jinja2, texte échappé), pèse environ 3 Ko, n'utilise pas de JavaScript et s'adapte au mode sombre. Elle est mise en cache 5 minutes. Les produits disponibles apparaissent en premier. Chaque produit a un bouton « Commander » qui ouvre WhatsApp avec un message prérempli. Les balises Open Graph et une image d'aperçu donnent une belle vignette quand le lien est partagé dans WhatsApp. |
| **Lien court** | `https://<domaine>/s/<slug>`, par exemple `/s/boutique-moussa-a1b2c3`. Le slug est créé avec la boutique et ne change pas. |
| **Position** | Le bouton « Utiliser ma position » prend une position de précision moyenne. Le serveur l'arrondit à environ 500 m à l'enregistrement, et l'annuaire n'affiche que des distances arrondies aux 100 m supérieurs. Le commerçant peut retirer sa position à tout moment. |
| **Annuaire** | Recherche PostGIS (`ST_DWithin` puis tri par `ST_Distance`) sur les boutiques publiques qui ont une position, avec un filtre par activité et un rayon de 1, 5 ou 20 km. Elle est publique : les clients pourront la consulter sans compte. |
| **Photos** | La page publique affiche des produits sans photo : les photos restent sur le téléphone (voir Phase 5). |

## 14. Phase 7 : modules 7 et 8 (tontine, score de confiance)

| Sujet | Décision |
|---|---|
| **Tontine : principe** | N membres, donc N tours. Au tour k, chaque membre cotise et le membre d'ordre k reçoit la cagnotte. L'échéance du tour k est la date de début plus k − 1 jours, semaines ou mois (le 31 devient le dernier jour des mois plus courts). |
| **Tontine : cotisations** | Un toucher sur un membre note sa cotisation, un deuxième l'annule. Tout fonctionne sans internet. L'identifiant d'une cotisation est calculé à partir du membre et du tour (empreinte SHA-256 au format UUID) : deux téléphones qui notent la même cotisation écrivent la même ligne, donc jamais de double comptage. |
| **Tontine : transparence** | Une cotisation non payée après son échéance est marquée « en retard ». Les retards des tours passés restent visibles. Rappel individuel par WhatsApp. Le bouton « Partager le récapitulatif » envoie au groupe WhatsApp le tour, le bénéficiaire, le montant collecté et l'état de chaque membre (✅, ❗ ou ⏳). |
| **Score : où il est calculé** | Sur le serveur, à partir des données synchronisées : un score calculé sur le téléphone pourrait être modifié, ce qui lui ôterait toute valeur pour un organisme de crédit. L'application synchronise d'abord, puis demande le calcul. Le dernier résultat reste affiché sans internet. |
| **Score : explication** | 5 facteurs, chacun avec ses points, son maximum, le détail du calcul en langage simple et un conseil pour progresser. Arrondi à la demi supérieure. L'algorithme est testé facteur par facteur. |
| **Score : consentement** | Rien n'est partagé par défaut. Avec l'accord explicite du commerçant, le rapport PDF (imprimé sur le téléphone) contient un lien de vérification `/v/{id}`. Dès que l'accord est retiré, ce lien n'affiche plus rien : l'accord est vraiment révocable, même après l'envoi du PDF. |
| **Avertissement** | « Ce n'est pas une décision de crédit » figure sur l'écran, dans le PDF et sur la page de vérification. |
| **Mode démonstration** | Un score d'exemple (68/100), clairement indiqué comme exemple, et une tontine de 5 membres. |

## 15. Phase 8 : modules 9, 10 et 11 (achats groupés, formations audio, badges et objectifs)

| Sujet | Décision |
|---|---|
| **Achats groupés : principe** | Un commerçant propose un produit, un prix visé par unité, une quantité totale et une date limite (60 jours au plus). Les autres indiquent leur quantité. La barre montre le total réuni. L'état est calculé par le serveur : « ouvert », « objectif atteint », « terminé » (date passée) ou « annulé ». |
| **Achats groupés : en ligne** | Plusieurs boutiques sont concernées : ces écrans demandent internet et ne passent pas par l'outbox. Chaque action renvoie la liste à jour. La création est idempotente (UUID choisi par le téléphone). Une quantité de 0 retire le commerçant. Seul l'organisateur peut annuler. Après la date limite, plus aucune modification n'est possible (`409 group_order_closed`). |
| **Achats groupés : contact** | Le paiement et la livraison se règlent hors de l'application, sur WhatsApp. Le lien WhatsApp de l'organisateur est montré aux participants, jamais son adresse précise. |
| **Formations : contenu** | 5 leçons courtes (3 à 4 minutes) livrées avec l'application : séparer l'argent de la boutique et de la maison, calculer son bénéfice, faire crédit sans perdre d'argent, gérer son stock, Wave et Orange Money en sécurité. Elles marchent sans internet. |
| **Formations : lecteur** | La voix du téléphone lit la leçon paragraphe par paragraphe. Le paragraphe lu est surligné, et un toucher sur un paragraphe y saute. Chaque lecture porte un jeton : une fin de lecture arrivée après une pause ou un saut est ignorée. La position est enregistrée sur le téléphone, et la lecture reprend là où elle s'était arrêtée. |
| **Formations : wolof** | Les voix des téléphones ne parlent pas wolof. Chaque leçon a un champ `audio` (un enregistrement par paragraphe et par langue), vide pour l'instant. Quand les enregistrements existeront, ils remplaceront la voix du téléphone sans changer les écrans. |
| **Badges** | 9 badges, calculés sur le téléphone à partir de SQLite : première vente, 7 jours de suite, 100 ventes, 10 dépenses, 5 remboursements, 5 produits, première leçon, toutes les leçons, une tontine. Les annulations ne comptent pas. Un badge se gagne et ne se perd jamais. Chaque badge non gagné montre sa progression (« 2 sur 5 »). |
| **Fête** | Un nouveau badge est fêté une seule fois : vibration légère, fenêtre « Nouveau badge ! » et confettis. Les confettis ne s'affichent pas si le téléphone demande de réduire les animations. La liste des badges déjà fêtés reste sur le téléphone. |
| **Objectifs** | 3 objectifs facultatifs, un par type : ventes du mois, jours notés dans la semaine, crédits récupérés dans le mois. Ils sont enregistrés dans la table synchronisée `goals` (cible seulement) ; la progression est recalculée sur le téléphone. Une suggestion de montant est proposée (10 % de plus que le mois en cours). |
| **Ton** | Jamais de reproche ni de message culpabilisant : « Encore 4 jours cette semaine », « Objectif atteint, bravo ! ». Une suite de jours en cours compte encore la veille, car la journée n'est peut-être pas finie. |
| **Mode démonstration** | 3 achats groupés d'exemple, 2 objectifs fixés. Les badges déjà mérités par les données d'exemple sont fêtés à l'arrivée sur l'accueil. |

## 16. Phase 9 : abonnement, données personnelles, sécurité, publication

| Sujet | Décision |
|---|---|
| **Formules** | Gratuit : tout l'essentiel (ventes, dettes, stock, reçus, boutique en ligne, tontine, score, achats groupés, formations, hors ligne). Premium (2 000 F par mois ou 20 000 F par an) : rappels SMS automatiques et plusieurs boutiques, c'est-à-dire ce qui coûte à l'exploitant. Essai de 30 jours, une fois par compte. |
| **Droits** | Calculés par le serveur (`plan_of`) : premium tant que `current_period_end` n'est pas dépassée. Le téléphone garde la dernière réponse et l'applique hors ligne. Le serveur refuse un rappel SMS (`premium_required`) et une deuxième boutique sans premium ; les rappels automatiques du worker ne concernent que les boutiques premium. |
| **Paiement** | Pas de prestataire branché : paiement Wave / Orange Money hors application, puis activation par script (`app.scripts.premium`). La période payée s'ajoute à la fin de la période en cours. Aucun bouton de paiement dans les versions des stores (règles Google Play et Apple) ; seulement dans l'APK de test. |
| **Export** | JSON complet côté serveur (toutes les tables de chaque boutique, sans la position exacte). Sans internet ou en démonstration, export de ce qui est sur le téléphone. Partage par la feuille de partage du téléphone. |
| **Suppression** | Le commerçant tape « SUPPRIMER ». Les lignes sont effacées table par table, des enfants vers les parents (les annulations avant les écritures annulées, à cause des clés RESTRICT), puis le profil ; le compte Supabase Auth est supprimé si la clé service_role est configurée. Le téléphone efface ensuite ses données et revient à l'écran de connexion. Seule une ligne d'audit sans donnée personnelle reste. |
| **Sécurité** | Voir [securite.md](securite.md) : en-têtes de sécurité, schéma de l'API masqué en production, politique de contenu stricte sur les pages HTML, dépendances auditées. |
| **Publication** | Voir [publication.md](publication.md) : version 1.0.0, profil EAS `production`, autorisations réduites au nécessaire (micro et position en arrière-plan bloqués), pages légales publiques, textes des stores et formulaires de confidentialité. |

## 17. Module 12 : marketplace

| Sujet | Décision |
|---|---|
| **Accès** | Depuis Plus › Marketplace. L'onglet Stock reste la gestion du stock (décision prise au lancement du projet). |
| **Écrans** | D'après les maquettes Figma : Explorer (recherche, bandeau « Vendre », catégories, grille), Détail du produit, Discussion, Mon espace (compteurs, mes annonces, discussions, commandes), Publier un produit, Votre commande, plus Mes commandes (ventes et achats). |
| **En ligne seulement** | Le marketplace concerne plusieurs utilisateurs : pas d'outbox ni de copie SQLite. Sans internet, un message clair s'affiche. Le mode démonstration fonctionne avec des données d'exemple en mémoire. |
| **Photos** | Recadrées en carré, 800 px, JPEG 60 % sur le téléphone (environ 80 à 200 Ko), envoyées en base64, refusées au-delà de 300 Ko ou si ce n'est pas un JPEG ou un PNG. Elles sont gardées en base (`listing_photos`) pour fonctionner sans réglage de stockage ; à déplacer vers Supabase Storage quand le volume augmentera. Lecture publique par identifiant non devinable, mise en cache 7 jours. |
| **Confiance** | Le numéro du vendeur n'est jamais publié. Dans une discussion, chacun peut partager son numéro, visible par l'autre personne seulement. Pour commander, l'acheteur donne son numéro au vendeur. « Téléphone vérifié » = compte créé avec un numéro confirmé par SMS. Pas de notes ni d'avis tant qu'il n'existe pas de transactions vérifiées : aucun chiffre inventé. |
| **Modération** | Annonce : signalement (arnaque, produit interdit, informations fausses), retirée après 3 signalements de personnes différentes. Personne : depuis une discussion, « Bloquer » (plus de messages ni de commandes dans les deux sens, ses annonces masquées pour moi, déblocable) et « Signaler » (arnaque, harcèlement, contenu choquant ; enregistré dans `user_reports` pour l'équipe, et bloque aussi). Exigé par Google Play (contenus créés par les utilisateurs) et Apple (règle 1.2). |
| **Sécurité** | Publier demande d'accepter les règles (produit légal et autorisé, liste des interdits). Trois signalements de personnes différentes retirent l'annonce. Un message qui ressemble à un code (« code 4821 ») déclenche un avertissement avant l'envoi. Messages limités à 30 par minute. |
| **Commandes** | Paiement à la livraison seulement : le paiement en ligne (Wave, Orange Money, carte) demande un prestataire de paiement, pas encore branché ; l'option est affichée « bientôt ». Prix et livraison figés au moment de la commande. Le vendeur confirme, puis marque « livrée » (l'annonce passe « vendue ») ; chacun peut annuler selon l'étape. |
| **Discussions** | Rafraîchies toutes les 5 secondes tant que l'écran est ouvert (pas de notifications push pour l'instant). Messages idempotents (UUID du téléphone). |
| **Données personnelles** | Les annonces, commandes et messages envoyés sont dans l'export ; tout est effacé avec le compte (clés étrangères en cascade). |

## 18. Paiement en ligne (PayTech, ou PayDunya)

| Sujet | Décision |
|---|---|
| **Prestataire** | PayTech (inscriptions PayDunya fermées au moment du choix), « paiement avec redirection » : Wave, Orange Money, Free Money et carte en une seule intégration. Le client paie sur la page du prestataire ; ni carte ni code ne passent par nos serveurs. Interface `PaymentProvider` : PayTech est utilisé si ses clés sont présentes, sinon PayDunya. |
| **Source de vérité** | PayTech : la notification IPN signée (HMAC-SHA256 avec la clé secrète) ; le format de réponse de son API d'état n'étant pas documenté, elle n'est lue que prudemment (sinon « en attente »). PayDunya : l'API de vérification, après contrôle du hash de la notification. En production, le montant reçu doit égaler le montant attendu (en test, PayTech ne débite que 100 à 150 F). Application idempotente. |
| **Abonnement** | Paiement d'1 mois ou 1 an ; la période s'ajoute à la période en cours. Proposé seulement dans l'APK hors store (règles Google Play et Apple pour les services numériques). |
| **Marketplace** | Commande `unpaid` invisible pour le vendeur jusqu'au paiement ; prix figés ; paiement annulé ou refusé = commande annulée. Les fonds arrivent sur le compte de l'exploitant : reversement aux vendeurs à organiser (offre « Paiement et Redistribution » de PayDunya), voir [paiement.md](paiement.md). |
| **Sans clés** | Tout fonctionne comme avant (paiement à la livraison) ; l'option en ligne est affichée « bientôt ». |

## 19. Notifications push

| Sujet | Décision |
|---|---|
| **Service** | Service push d'Expo (un seul envoi pour Android et iPhone, sans clé sur le serveur). Jeton enregistré avec l'appareil (`devices.push_token`) ; un enregistrement sans jeton garde le précédent. |
| **Fiabilité** | Les services mettent la notification en file sur la session ; elle ne part qu'après validation de la transaction (événement `after_commit`), en tâche de fond à la fermeture de la session. Échec d'envoi : journalisé, sans effet sur l'action. Jeton « DeviceNotRegistered » : effacé. |
| **Événements** | Message reçu, nouvelle commande (vendeur), changement d'état d'une commande (autre partie), paiement reçu (acheteur), premium activé. Toucher = ouverture de l'écran concerné. |
| **Autorisation** | Demandée après une action du marketplace (publier, écrire, commander), une seule fois ; puis depuis Plus › Notifications (renvoie vers les réglages si refusée). |
| **Limites** | Expo Go Android ne reçoit pas les notifications push ; APK et Google Play demandent Firebase (FCM), l'App Store une clé Apple (créée par EAS). Voir [notifications.md](notifications.md). |

## 20. Motion design

| Sujet | Décision |
|---|---|
| **Source unique** | `design/tokens.json` contient aussi le mouvement : 5 durées (100 à 1 200 ms) et 4 courbes. L'application, les animations Lottie, le script After Effects et le nuancier Adobe en sont générés (`npm run tokens`, `npm run motion`). |
| **Dans l'application** | `lottie-react-native` (et `@lottiefiles/dotlottie-react` pour le web). Composant `<Animation name="success" />` : succès quand une dette est soldée, badge gagné. Si le téléphone demande de réduire les animations, on affiche directement l'image finale. |
| **Lottie** | Générées par `mobile/scripts/build-lottie.ts` (calques de forme, 60 images/s, 512×512), vérifiées avec lottie-web. Un export Bodymovin d'After Effects du même nom les remplace sans changer le code. |
| **After Effects** | Script `MonCommerce_Projet.jsx` (ExtendScript) : dossiers du projet, solides de couleur, compositions `MC_Logo_Reveal`, `MC_Short_Template` (zones sûres), `MC_Story_Carre`, et `MC_Succes` / `MC_Badge` prêtes pour l'export Lottie. Courbes converties en influence After Effects. |
| **Skills vidéo** | Skills de Melvynx (`video-agent-skills` et `better` de `shared-skills`) installés par `npx skills add` dans `.claude/skills/` (versions dans `skills-lock.json`). Dossier de travail `video-agent/` ; médias lourds hors de git. |
