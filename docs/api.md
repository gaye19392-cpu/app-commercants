# API v1 : contrat pour l'application mobile

Base : `https://<hôte>/api/v1`. Documentation interactive (Swagger) : `/docs` (désactivée en production).

## Règles communes

- **Connexion** : chaque requête porte l'access token Supabase dans `Authorization: Bearer <jeton>`. Le jeton est obtenu côté téléphone par Google, Apple ou un code SMS (Supabase Auth) et rafraîchi par le SDK Supabase.
- **Après chaque connexion**, appeler `POST /me/bootstrap`. Sans profil, les autres routes répondent `409 profile_missing`.
- **Erreurs** : toujours `{"error": {"code": "...", "message": "...", "details": {...}}}`. L'application affiche un texte traduit d'après `code`, jamais `message`.
- **Compression** : les corps peuvent être envoyés en gzip (`Content-Encoding: gzip`, 5 Mo décompressés au maximum). Les réponses de plus de 1 Ko sont compressées si le téléphone envoie `Accept-Encoding: gzip`.
- **Limitation du débit** : 120 requêtes par minute par utilisateur (30 pour `/sync`). Au-delà : `429 rate_limited`, avec `details.retry_after` en secondes.
- **Dates** : ISO 8601 avec fuseau (`2026-11-28T09:00:00Z`). Une date sans fuseau est refusée.
- **Montants** : entiers en FCFA.
- **Identifiants** : UUID v4 générés par le téléphone.
- **Traçage** : chaque réponse porte `X-Request-ID`, à joindre à un signalement de problème.

## Codes d'erreur

| HTTP | code | Que doit faire l'application |
|---|---|---|
| 401 | `unauthorized`, `invalid_token` | Revenir à l'écran de connexion |
| 401 | `token_expired` | Rafraîchir la session Supabase, puis réessayer |
| 404 | `not_found` | Élément introuvable (ou appartenant à quelqu'un d'autre) |
| 409 | `profile_missing` | Appeler `POST /me/bootstrap` |
| 409 | `consent_outdated` | Réafficher la politique de confidentialité (`details.current_version`) |
| 409 | `id_conflict` | Régénérer un UUID (cas extrêmement rare) |
| 413 | `batch_too_large`, `payload_too_large` | Envoyer des lots plus petits |
| 422 | `validation_error` | Champs invalides listés dans `details.fields` |
| 429 | `rate_limited` | Attendre `details.retry_after` secondes |
| 500 | `internal_error` | Réessayer plus tard. Les données restent sur le téléphone. |

## Profil

| Méthode | Route | Rôle |
|---|---|---|
| POST | `/me/bootstrap` | Crée le profil à la première connexion (201), puis le met à jour (200). Renvoie `user`, `shops`, `created`, `consent_version`. |
| GET | `/me` | Mon profil |
| PATCH | `/me` | `full_name`, `language` (`fr`/`wo`/`both`), `usage_mode` (`icons`/`voice`/`text`), `main_difficulty` |
| POST | `/me/consent` | `{"version": "<consent_version>", "accepted": true}` : consentement horodaté |
| PUT | `/me/devices` | `{"id", "platform": "android"/"ios", "app_version", "push_token"}` : enregistre ce téléphone. Sans `push_token`, le jeton déjà connu est gardé. Les notifications push (messages, commandes, paiements) partent vers ce jeton. |

`user.consent_required` est vrai tant que la version en vigueur n'a pas été acceptée.

## Boutiques

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/shops` | Mes boutiques |
| POST | `/shops` | `{"id", "name", "activity_type", "zone", "city", "phone", "latitude", "longitude"}`. Idempotent : le même `id` renvoie la même boutique (200). |
| GET | `/shops/{id}` | Une boutique |
| PATCH | `/shops/{id}` | Modifier (nom, activité, quartier, ville, téléphone, employés, visibilité, position) |

`activity_type` : `food`, `clothing`, `tailoring`, `restaurant`, `phones`, `services`, `other`. La position est arrondie à environ 500 m avant d'être enregistrée.

## Rapports

`GET /reports/summary?shop_id=…&period=day|week|month` : ventes, dépenses et bénéfice de la période, à l'heure de Dakar. La semaine va du lundi au dimanche.

| Champ | Contenu |
|---|---|
| `sales_total`, `sales_count`, `sales_by_method` | Ventes de la période (crédit compris), par moyen de paiement |
| `expenses_business` | Dépenses du commerce |
| `expenses_personal` | Argent de la maison (affiché à part) |
| `profit` | `sales_total − expenses_business` |
| `debts_outstanding`, `debts_late` | Total à recouvrer, nombre de dettes en retard |
| `top_products` | 5 produits les plus vendus de la période |
| `daily` | Les 7 derniers jours (ventes et dépenses du commerce), aujourd'hui inclus |

Une vente ou une dépense annulée ne compte pas, et son écriture d'annulation non plus. Le téléphone fait exactement le même calcul hors ligne.

## Reçus

`GET /receipts/{sale_id}/pdf?shop_id=…` : reçu de la vente en PDF (format A6). Il reprend le numéro attribué par le téléphone (table `receipts`), les lignes, le total, ce qui est déjà payé et le reste à payer pour une vente à crédit, ainsi que la mention « VENTE ANNULÉE » si la vente a été annulée. Le téléphone sait aussi produire ce PDF sans internet.

## Boutique en ligne et annuaire (sans connexion)

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/s/{slug}` | Page HTML publique de la boutique (environ 3 Ko, sans JavaScript, balises Open Graph pour l'aperçu dans WhatsApp, bouton « Commander sur WhatsApp »). 404 si la boutique n'est pas publique. |
| GET | `/api/v1/public/shops/{slug}` | La même chose en JSON |
| GET | `/api/v1/directory?lat=…&lng=…&radius_km=5&activity=food` | Boutiques publiques dans le rayon demandé (50 km maximum), de la plus proche à la plus lointaine. La distance est arrondie aux 100 m supérieurs. |

Ce qui est publié : le nom, l'activité, le quartier et le téléphone de la boutique, ses produits, leurs prix de vente et leur disponibilité. Ce qui ne l'est jamais : les prix d'achat, les quantités, les ventes, les dettes, la position exacte. `ShopOut.public_url` donne le lien de la boutique quand elle est publique. Ces routes sont limitées à 60 requêtes par minute et par adresse IP.

## Score de confiance

| Méthode | Route | Rôle |
|---|---|---|
| POST | `/reports/trust-score?shop_id=…` | Calcule et enregistre le score (0 à 100) avec ses 5 facteurs expliqués : points, maximum, détail et conseil pour progresser. |
| PUT | `/reports/trust-score/{id}/consent?shop_id=…` | `{"shared": true}` donne l'accord de partage, `false` le retire. L'action est notée dans le journal d'audit. |
| GET | `/v/{id}` | Page publique de vérification, visible **uniquement** tant que l'accord est donné (404 sinon). |

Pondérations : régularité de saisie 30, ancienneté 15, volume 20, remboursements des clients 20 (note neutre de 10 sans dette échue), suivi des dépenses 15. Niveaux : moins de 40 « à construire », 40 à 69 « bon », 70 et plus « très bon ». Ce n'est pas une décision de crédit.

## Abonnement

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/me/subscription` | `plan` (`free`/`premium`), `status` (`none`, `trialing`, `active`, `expired`), `current_period_end`, `trial_available`, `trial_days`, `premium_features`, `prices` (`month`, `year`), `support_whatsapp` |
| POST | `/me/subscription/trial` | Essai premium de 30 jours, une seule fois (`409 trial_used` ensuite) |

Le premium couvre les rappels SMS (`premium_required` dans `rejected` de `/sync/push` sinon) et une deuxième boutique (`403 premium_required`, `details.feature = multi_shop`). Le reste est gratuit.

## Mes données

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/me/export` | Tout ce que le serveur garde : profil, appareils, abonnements, et pour chaque boutique toutes ses tables, scores, achats groupés et badges (JSON, en pièce jointe) |
| DELETE | `/me` | `{"confirm": "SUPPRIMER"}`. Efface le profil et toutes les boutiques, puis le compte Supabase Auth si la clé service_role est configurée. Réponse `{"deleted": true, "auth_deleted": bool}` |

Pages publiques : `/confidentialite`, `/suppression-compte`, et `/health/db` (état de la connexion à la base, sans identifiants).

## Paiement en ligne (PayTech, ou PayDunya)

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/payments/config` | `{"enabled", "mode"}` : le paiement en ligne est-il configuré (clés PayTech ou PayDunya présentes) ? |
| POST | `/me/subscription/checkout` | `{"months": 1 \| 12}` → `{"payment_id", "checkout_url", "amount"}`. Ouvrir `checkout_url`. |
| GET | `/payments/{id}` | État du paiement : `pending`, `completed`, `cancelled`, `failed`. Le premium s'active, ou la commande passe à `pending`, dès `completed`. |
| POST | `/payments/paytech/ipn` | Notification de PayTech (formulaire, signature `hmac_compute` = HMAC-SHA256(API_SECRET, « prix\|référence\|API_KEY ») vérifiée ; montant contrôlé en production). |
| POST | `/payments/paydunya/ipn` | Notification de PayDunya (hash SHA-512 vérifié, puis état redemandé à PayDunya). Actif seulement si PayDunya est le prestataire configuré. |

## Hook SMS de Supabase

| Méthode | Chemin | Rôle |
|---|---|---|
| POST | `/hooks/send-sms` | Appelé par Supabase Auth pour envoyer le code de connexion (`{"user": {"phone"}, "sms": {"otp"}}`). Signature Standard Webhooks vérifiée (`SUPABASE_SMS_HOOK_SECRET`, 5 min de tolérance), indicatif limité à `SMS_ALLOWED_PREFIXES`, envoi par `SMS_PROVIDER` (Orange). Réponse `{}` ou `{"error": {"http_code", "message"}}`. Voir [sms.md](sms.md). |
| GET | `/paiement/retour`, `/paiement/annule` | Pages où le prestataire renvoie le client (`?payment=` ou `?token=`), avec un bouton pour revenir dans l'application. |

Commande du marketplace avec `"payment_method": "online"` : la commande est créée en `unpaid` avec `checkout_url` et `payment_id` ; le vendeur ne la voit qu'une fois payée (`paid_online: true`, état `pending`). Un paiement annulé ou refusé annule la commande. Erreurs : `409 online_payment_unavailable` (pas de clés), `409 payment_not_accepted` (le vendeur ne l'accepte pas), `502 payment_provider_error`.

## Marketplace

Toutes les routes sont sous `/marketplace` et demandent la connexion, sauf la lecture des photos.

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/marketplace/listings?q=&category=&city=&before=&others=&limit=` | Annonces en ligne, les plus récentes d'abord (20 par page, `next_before` pour la suite). `category` : `fashion`, `home`, `electronics`, `food`, `beauty`, `other`. `others=true` : seulement les annonces des autres (bande « Sur la marketplace » de l'accueil) ; `limit` : 1 à 20. |
| GET | `/marketplace/listings/{id}` | Détail (photos, vendeur : nom, « téléphone vérifié », ancienneté, annonces en ligne ; jamais son numéro). Compte une vue. |
| PUT | `/marketplace/listings/{id}` | Créer ou modifier (`id` choisi par le téléphone). `publish: true` demande `legal_confirmed: true` (`422 legal_confirmation_required`). |
| POST | `/marketplace/listings/{id}/status` | `{"status": "active" \| "sold" \| "removed"}` |
| POST | `/marketplace/listings/{id}/report` | `{"reason": "scam" \| "forbidden" \| "wrong_info" \| "other"}` (204). 3 signalements de personnes différentes retirent l'annonce. |
| POST | `/marketplace/photos` | `{"data": "<JPEG ou PNG en base64>"}`, 300 Ko au plus (`413 photo_too_large`). Renvoie `id` et `url`. |
| GET | `/marketplace/photos/{id}` | L'image (publique, mise en cache 7 jours). |
| GET | `/marketplace/me` | Mon espace : nom, ancienneté, compteurs (en ligne, brouillons, vendues, discussions non lues, commandes à traiter), mes annonces. |
| POST | `/marketplace/listings/{id}/conversation` | Ouvre (ou retrouve) la discussion avec le vendeur. `409 own_listing` sur sa propre annonce. |
| GET | `/marketplace/conversations` | Mes discussions (acheteur et vendeur), avec `unread`. |
| GET | `/marketplace/conversations/{id}?after=` | Messages (200 au plus) ; marque la discussion comme lue. |
| POST | `/marketplace/conversations/{id}/messages` | `{"id", "body"}` (1 000 caractères au plus, idempotent, 30 par minute). |
| POST | `/marketplace/conversations/{id}/share-phone` | Rend mon numéro visible par l'autre personne de cette discussion seulement. |
| POST / DELETE | `/marketplace/conversations/{id}/block` | Bloquer / débloquer l'autre personne. Bloqué dans un sens ou dans l'autre : `403 blocked` pour les messages et les nouvelles discussions, `409 listing_unavailable` pour les commandes, numéro partagé masqué. Ses annonces disparaissent de `GET /marketplace/listings` pour celui qui bloque. La discussion renvoie `blocked_by_me` et `can_write`. |
| POST | `/marketplace/conversations/{id}/report` | `{"reason": "scam" \| "harassment" \| "inappropriate" \| "other", "block": true}` : signalement enregistré dans `user_reports` (un par personne signalée), et blocage sauf `block: false`. |
| POST | `/marketplace/listings/{id}/orders` | `{"id", "payment_method": "cash_on_delivery", "delivery_address", "phone"}` (201, idempotent). Prix et livraison figés. `online` : `409 online_payment_unavailable`. |
| GET | `/marketplace/orders` | `{"bought": [...], "sold": [...]}` |
| POST | `/marketplace/orders/{id}/status` | Vendeur : `pending` → `confirmed` ou `cancelled`, `confirmed` → `completed` (l'annonce passe « vendue ») ou `cancelled`. Acheteur : `pending` → `cancelled`. Sinon `409 invalid_transition`. |

## Achats groupés

Toutes ces routes prennent `?shop_id=…` et renvoient la liste à jour des achats groupés.

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/group-orders` | Achats groupés dont la date limite date de moins de 7 jours. Les achats annulés ne sont visibles que par l'organisateur et les participants. |
| POST | `/group-orders` | `{"id", "product_label", "target_price", "target_qty", "deadline", "my_qty"}` (201). Idempotent sur `id`. La date limite est comprise entre aujourd'hui et 60 jours. |
| PUT | `/group-orders/{id}/participation` | `{"qty": 5}` fixe ma quantité, `0` me retire. `409 group_order_closed` si l'achat est terminé ou annulé. |
| DELETE | `/group-orders/{id}` | Annulation, réservée à l'organisateur (404 pour les autres). |

Chaque élément contient : `joined_qty`, `participants`, `status` (`open`, `reached`, `closed`, `cancelled`), `my_qty`, `is_organizer`, et pour les autres commerçants `organizer_name`, `organizer_place` et `organizer_whatsapp`.

Les formations, les badges et les objectifs n'ont pas de route : les leçons sont dans l'application, les badges sont calculés sur le téléphone, et les objectifs passent par la synchronisation (table `goals`).

## Synchronisation

### `POST /sync/push`

```json
{
  "batch_id": "uuid du lot (réutilisé tel quel en cas de renvoi)",
  "shop_id": "uuid",
  "device_id": "identifiant du téléphone",
  "changes": [
    {"table": "sales", "op": "upsert", "id": "uuid", "data": {"total": 2500, "payment_method": "cash", "sold_at": "2026-11-28T09:00:00Z"}},
    {"table": "products", "op": "upsert", "id": "uuid", "base_version": 3, "fields": ["sell_price"], "data": {"sell_price": 2700}},
    {"table": "customers", "op": "delete", "id": "uuid"}
  ]
}
```

Réponse :

```json
{"batch_id": "…", "accepted": ["uuid", …], "rejected": [{"table", "id", "code", "message"}], "conflicts": [{"table", "id", "fields", "server_version"}], "replayed": false}
```

- 200 changements au maximum par lot. Ils sont appliqués dans l'ordre envoyé, donc les parents avant les enfants.
- **Renvoi après coupure** : même `batch_id`, et le serveur répond le résultat enregistré (`replayed: true`) sans rien réappliquer.
- `data` peut contenir la ligne complète de SQLite. Les colonnes gérées par le serveur sont ignorées : `id`, `shop_id`, `version`, `server_seq`, `updated_at`, `deleted_at`, `device_id`.
- **Après la réponse**, supprimer de l'outbox les changements `accepted` et `rejected`. Les `rejected` ne réussiront jamais : les afficher ou les journaliser.

**Règles par table**

| Tables | Règle |
|---|---|
| `sales`, `sale_items`, `expenses`, `payments` | Insertion seulement. Une modification est ignorée et une suppression est refusée (`immutable`). « Annuler » = nouvelle ligne avec `reverses_id`. |
| `products` | `stock_qty` est accepté à la création seulement. Ensuite le serveur le calcule : il baisse à chaque `sale_item` et remonte à l'annulation d'une vente. Pour un réassort, envoyer `{"stock_delta": 24}`. |
| `debts` | `amount_remaining` et `status` sont toujours calculés par le serveur à partir des paiements et de l'échéance. Seule `due_date` est modifiable. |
| Autres | Dernier écrit gagne, champ par champ. Envoyer `base_version` et `fields`. Si quelqu'un a modifié la ligne entre-temps, seuls les champs listés sont appliqués et un `conflict` est signalé. |

| `reminders` | Rappel `sms` : toujours enregistré « pending », puis envoyé par le worker. Le téléphone ne peut jamais le marquer « sent ». Rappel `whatsapp` : enregistré « sent », et met à jour `last_reminder_at` de la dette. |

**Codes de refus d'un changement** : `invalid_data` (type, valeur ou champ obligatoire), `immutable`, `deleted` (supprimé sur un autre appareil), `id_conflict`, `unknown_reference` (référence vers un élément d'une autre boutique ou inexistant).

### `GET /sync/pull?shop_id=…&cursor=…&limit=500`

```json
{"changes": [{"table", "id", "server_seq", "deleted", "data": {…ligne complète…}}], "next_cursor": 1234, "has_more": false, "server_time": "…"}
```

Appliquer les lignes dans l'ordre (upsert local, ou suppression si `deleted`). Enregistrer `next_cursor`, et répéter tant que `has_more` est vrai. Le curseur part de `0` à la première installation.

**Ordre conseillé** : `push` jusqu'à vider l'outbox, puis `pull` jusqu'à `has_more = false`.
