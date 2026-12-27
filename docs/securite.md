# Audit de sécurité (phase 9)

Date : 29 novembre 2026. Périmètre : API FastAPI (Render), base Supabase, application Expo, dépôt GitHub.

## Résumé

| Niveau | Nombre | État |
|---|---|---|
| Critique | 0 | — |
| Élevé | 3 | **À faire par le propriétaire** (réglages Supabase et Render, voir plus bas) |
| Moyen | 3 | 3 corrigés dans le code |
| Faible / accepté | 3 | documentés |

## À faire par le propriétaire avant la publication (élevé)

| # | Problème | Pourquoi c'est grave | Action |
|---|---|---|---|
| 1 | Le mot de passe de la base est apparu dans une conversation | Toute personne qui le lit peut lire et modifier toute la base | Supabase › Project Settings › Database › **Reset database password** (lettres et chiffres), puis mettre à jour `DATABASE_URL` dans Render et **Save, rebuild and deploy** |
| 2 | ~~Le numéro de test `221771234567` avec le code `123456` est actif~~ (corrigé le 27/12 : supprimé, remplacé par un numéro de revue privé) | N'importe qui peut se connecter à ce compte | Supabase › Authentication › Sign In / Providers › Phone : **supprimer le numéro de test**. Pour la revue Apple / Google, en créer un autre temporaire avec un code non trivial, puis le retirer après la revue. |
| 3 | Pas de vrai fournisseur de SMS | Les vrais utilisateurs ne peuvent pas recevoir le code de connexion | Brancher l'API SMS d'Orange par le hook Supabase « Send SMS » ([sms.md](sms.md)) ; seuls les numéros +221 reçoivent un code. Activer la protection anti-abus : Supabase › Authentication › **Rate Limits** (SMS par heure) et **Attack Protection** (CAPTCHA), pour éviter les envois de SMS frauduleux à vos frais. |

Recommandé aussi : ajouter `SUPABASE_SERVICE_ROLE_KEY` dans Render (Supabase › Project Settings › API Keys › clé **secret** / service_role, à coller **uniquement dans Render**). Sans elle, « Supprimer mon compte » efface toutes les données mais laisse le compte de connexion vide dans Supabase Auth.

## Corrigé dans le code (moyen)

| Problème | Correction |
|---|---|
| Le schéma de l'API (`/openapi.json`) était public en production | Désactivé en production, comme `/docs` |
| Pas d'en-têtes de sécurité | `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Strict-Transport-Security` (production) ; politique de contenu stricte (`default-src 'none'`) sur les pages HTML publiques, qui n'utilisent ni JavaScript ni ressource externe |
| `/health/db` montrait le nom d'hôte de la base | Masqué en production (seuls le type de connexion et le résultat restent) |

## Contrôles effectués (conformes)

| Domaine | Vérification | Résultat |
|---|---|---|
| Secrets | Recherche dans **tout l'historique git** (clés `sb_secret_`, `service_role`, JWT, mots de passe de base, clés AWS, certificats) | Aucun secret ; `.env` jamais versionné |
| Accès direct à la base | Appel de l'API REST Supabase avec un vrai jeton utilisateur sur la table `users` | Refusé (`42501 permission denied`) : RLS active sans politique, droits retirés à `anon` et `authenticated` |
| Authentification | Signature (JWKS ES256 ou HS256), émetteur, audience, expiration vérifiés ; tests unitaires | Conforme ; raison du refus journalisée, jamais le jeton |
| Autorisation | Chaque route vérifie que la boutique appartient à l'utilisateur ; une boutique d'autrui répond 404 (on ne révèle pas son existence) | Conforme (tests) |
| Injection SQL | Requêtes SQLAlchemy paramétrées partout | Conforme |
| Limitation du débit | 120 req/min par utilisateur, 30 pour la synchronisation, 60/min par IP pour les pages publiques | Conforme (stockage en mémoire : une seule instance sur Render) |
| Corps de requête | Gzip limité à 5 Mo décompressés (archives piégées) ; 200 changements par lot | Conforme |
| Données financières | Ventes, dépenses et paiements non modifiables (déclencheur PostgreSQL) ; annulation par écriture inverse | Conforme |
| Vie privée | Position arrondie à ~500 m ; boutique publique et score partagé seulement avec accord explicite et révocable ; consentement versionné et horodaté ; SMS seulement avec accord du client | Conforme |
| Droits RGPD / loi 2008-12 | Export complet (`GET /me/export`) et suppression définitive (`DELETE /me`) depuis l'application ; pages publiques `/confidentialite` et `/suppression-compte` | Conforme |
| Téléphone | Session dans le coffre sécurisé (SecureStore), code secret haché (scrypt) avec blocage après erreurs, verrouillage après 2 min en arrière-plan | Conforme |
| Dépendances Python | `pip-audit` sur les dépendances de production | Aucune vulnérabilité connue |
| Dépendances JavaScript | `npm audit --omit=dev` | 20 alertes « moyennes », toutes dans `glob` / `minimatch` utilisés par les **outils de construction** d'Expo (pas dans l'application installée). Risque accepté, à revoir à la prochaine mise à jour d'Expo. |

## Risques acceptés (faible)

- `/health/db` reste public : il ne donne que le type de connexion et la nature d'une erreur, utile pour dépanner.
- Le serveur gratuit de Render s'endort : disponibilité, pas sécurité. Pour une vraie exploitation, passer à l'offre payante (environ 7 $ par mois) et déployer le worker des rappels SMS.
- Les photos de produits restent sur le téléphone (pas encore envoyées au stockage Supabase) : aucune exposition, mais pas de sauvegarde.
