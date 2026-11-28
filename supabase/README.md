# Installer la base de données sur Supabase

`schema_initial.sql` contient **toutes** les migrations Alembic (0001 → 0003) en un seul script :
PostGIS, les 27 tables, la synchronisation, l'immuabilité des écritures financières et la RLS.

## Première installation (base vide)

1. Supabase → **SQL Editor** → **New query**.
2. Collez tout le contenu de `schema_initial.sql`, puis cliquez sur **Run**.
3. Vérifiez dans **Database → Tables** : 28 tables dans le schéma `public` (27 + `alembic_version`).

Le script est dans une transaction : en cas d'erreur, rien n'est créé et on peut le relancer.

## Migrations suivantes

Une fois le backend relié à Supabase, les nouvelles migrations s'appliquent avec
`uv run alembic upgrade head` (la table `alembic_version` sait déjà que 0003 est installée).

## Régénérer le fichier après un changement de migration

```bash
cd backend && uv run alembic upgrade head --sql > ../supabase/schema_initial.sql
```

Un test (`tests/test_offline_sql.py`) vérifie que ce fichier est toujours à jour.
