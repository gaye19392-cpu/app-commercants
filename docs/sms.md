# Envoyer les vrais SMS (codes de connexion) avec Orange

Les codes de connexion partent par l'**API SMS d'Orange**, un opérateur sénégalais. Twilio a été écarté : il refuse d'envoyer des SMS vers des numéros sénégalais.

Supabase n'envoie pas le SMS lui-même. Il appelle l'API Mon Commerce (le « hook Send SMS »), qui vérifie la demande puis envoie le SMS chez Orange :

```mermaid
sequenceDiagram
    participant A as Application
    participant S as Supabase Auth
    participant M as API Mon Commerce (Render)
    participant O as Orange SMS
    A->>S: « Recevoir le code » pour +221…
    S->>M: POST /api/v1/hooks/send-sms (signé)
    M->>M: vérifie la signature et l'indicatif +221
    M->>O: jeton OAuth (gardé 1 h), puis envoi du SMS
    O-->>A: « Votre code Mon Commerce : 482913… »
    M-->>S: 200 {}
```

**Règle de sécurité** : les clés Orange et le secret du hook se collent uniquement dans Render (et le secret aussi dans Supabase), jamais dans le chat ni dans le code.

## 1. Créer le compte Orange Developer

1. Allez sur https://developer.orange.com, cliquez sur **Sign up** et créez un compte avec votre vrai nom et votre vrai numéro. Confirmez l'e-mail.
2. Ouvrez **My apps**, puis **Create a new app**. Nom : `Mon Commerce`.
3. Dans le catalogue des API, ouvrez l'API **SMS** pour le **Sénégal** (« SMS Africa », pays Sénégal), puis abonnez votre application `Mon Commerce` à cette API.
4. Sur la page de l'application, notez l'emplacement du **Client ID** et du **Client secret** : vous les collerez dans Render à l'étape 3.
5. Forfait de SMS : Orange propose en général un petit forfait de démarrage pour tester. Pour la suite, achetez un forfait (« bundle ») depuis la page de l'API. Sans forfait, Orange refuse l'envoi (erreur 403).
6. Nom d'expéditeur : par défaut, le SMS arrive d'un numéro court d'Orange. Pour afficher « MonCommerce », demandez un **sender name** à Orange depuis la page de l'API. Une fois validé, ajoutez dans Render `ORANGE_SMS_SENDER_NAME` = `MonCommerce`.

## 2. Créer le hook dans Supabase

1. Supabase, **Authentication**, puis **Hooks** (ou **Auth Hooks**), puis **Add hook** et **Send SMS hook**.
2. Type **HTTPS**. URL : `https://mon-commerce-api.onrender.com/api/v1/hooks/send-sms`
3. Cliquez sur **Generate secret** et copiez le secret (il commence par `v1,whsec_`). Gardez la page ouverte.
4. Cliquez sur **Create**. Le fournisseur **Phone** doit rester activé.

## 3. Coller les valeurs dans Render

Service **mon-commerce-api**, onglet **Environment** :

| Variable | Valeur |
|---|---|
| `SMS_PROVIDER` | `orange` |
| `ORANGE_CLIENT_ID` | le Client ID d'Orange |
| `ORANGE_CLIENT_SECRET` | le Client secret d'Orange |
| `SUPABASE_SMS_HOOK_SECRET` | le secret du hook (`v1,whsec_…`) |

Puis **Save, rebuild and deploy**.

## 4. Tester, puis retirer les numéros de test

1. Ouvrez d'abord https://mon-commerce-api.onrender.com/health pour réveiller le serveur (voir l'avertissement ci-dessous).
2. Sur le téléphone, déconnectez-vous, puis connectez-vous avec votre **vrai numéro**. Le SMS doit arriver en moins d'une minute.
3. Si le SMS arrive : Supabase, **Authentication**, **Sign In / Providers**, **Phone**, **Test Phone Numbers and OTPs** : videz la case, puis **Save**.
4. Supabase, **Authentication**, **Rate Limits** : limitez les SMS à environ **30 par heure**.

## Si le SMS n'arrive pas

Render, onglet **Logs** du service, cherchez `sms_hook` :

| Ligne dans les journaux | Cause | Correction |
|---|---|---|
| aucune ligne `sms_hook` | le hook n'est pas appelé | URL du hook dans Supabase ; hook bien activé ; serveur endormi (voir ci-dessous) |
| `sms_hook_bad_signature` | secret différent | recopier le secret du hook dans `SUPABASE_SMS_HOOK_SECRET` |
| `sms_hook_send_failed` … `Orange OAuth 401` | Client ID ou secret faux | recopier les deux valeurs depuis Orange |
| `sms_hook_send_failed` … `Orange SMS 403` | forfait épuisé ou application non abonnée à l'API Sénégal | acheter un forfait ; vérifier l'abonnement |
| `sms_hook_country_refused` | numéro hors Sénégal | voulu : seuls les numéros +221 reçoivent un code (`SMS_ALLOWED_PREFIXES`) |
| page `…/hooks/send-sms` : `Hook SMS non configuré` | `SUPABASE_SMS_HOOK_SECRET` vide | coller le secret, redéployer |

⚠️ **Serveur endormi** : l'offre gratuite de Render endort l'API après 15 minutes sans visite, et le réveil prend environ une minute. Supabase n'attend que quelques secondes : le premier SMS après une pause échoue, le suivant passe. Avant de publier, passez à l'offre payante de Render (environ 7 $ par mois), qui ne s'endort pas.

## Ce que fait l'API

- Vérifie la signature Standard Webhooks de Supabase (en-têtes `webhook-id`, `webhook-timestamp`, `webhook-signature`), refuse une requête de plus de 5 minutes.
- N'envoie qu'aux indicatifs de `SMS_ALLOWED_PREFIXES` (par défaut `["+221"]`) : protection contre la fraude aux SMS internationaux surtaxés.
- Texte : « Votre code Mon Commerce : 482913. Ne le donnez à personne. » (un seul SMS).
- Garde le jeton OAuth d'Orange environ une heure, et en redemande un si Orange le refuse.
- Le même fournisseur sert aux rappels de dettes du worker (`SMS_PROVIDER=orange`).
- Code : `backend/app/api/v1/hooks.py`, `backend/app/services/sms.py`, tests dans `backend/tests/test_sms_hook.py`.
