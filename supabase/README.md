# Installer la base de données sur Supabase

`schema_initial.sql` contient **toutes** les migrations Alembic (0001 → 0004) en un seul script :
PostGIS, les 33 tables (dont le marketplace), la synchronisation, l'immuabilité des écritures financières et la RLS.

## Première installation (base vide)

1. Supabase → **SQL Editor** → **New query**.
2. Collez tout le contenu de `schema_initial.sql`, puis cliquez sur **Run**.
3. Vérifiez dans **Database → Tables** : 34 tables dans le schéma `public` (33 + `alembic_version`).

Le script est dans une transaction : en cas d'erreur, rien n'est créé et on peut le relancer.

## Base déjà installée en version 0003 : ajouter le marketplace (0004)

1. Supabase → **SQL Editor** → **New query**.
2. Collez tout le contenu de `migration_0004_marketplace.sql`, puis cliquez sur **Run**.
3. Vérifiez dans **Database → Tables** : les tables `listings`, `listing_photos`, `conversations`, `messages`, `orders` et `listing_reports` apparaissent, et `alembic_version` contient `0004`.

Le script est dans une transaction : en cas d'erreur, rien n'est créé.

## Ajouter le blocage et le signalement des personnes (0006)

Pour une base déjà en version 0005 (paiements en ligne installés) :

1. Supabase → **SQL Editor** → **New query**.
2. Collez tout le contenu de `migration_0006_moderation.sql`, puis cliquez sur **Run**.
3. Vérifiez dans **Database → Tables** : `user_blocks` et `user_reports` apparaissent, et `alembic_version` contient `0006`.

## Profil de la boutique et caisse des dépenses (0007)

Pour une base déjà en version 0006 : collez `migration_0007_profil_caisse.sql` dans le SQL Editor, puis **Run**.
Colonnes ajoutées : `shops.address`, `email`, `ninea`, `rccm`, `logo` et `expenses.method` (toutes facultatives).
`alembic_version` passe à `0007`. **À appliquer avant de déployer le serveur** (le serveur lit ces colonnes).

## Migrations suivantes

Elles peuvent aussi s'appliquer avec `uv run alembic upgrade head` depuis le dossier `backend`, avec `DATABASE_URL` pointant vers Supabase.

## Régénérer le fichier après un changement de migration

```bash
cd backend && uv run alembic upgrade head --sql > ../supabase/schema_initial.sql
```

```bash
cd backend && uv run alembic upgrade 0003:0004 --sql > ../supabase/migration_0004_marketplace.sql
```

Un test (`tests/test_offline_sql.py`) vérifie que ce fichier est toujours à jour.
