# Mettre l'application en ligne et la tester sur un téléphone

Trois étapes, à faire dans l'ordre. Comptez environ 1 h 30, dont beaucoup d'attente pendant les constructions.

| Étape | Où | Durée |
|---|---|---|
| 1. Mettre l'API en ligne | render.com | 20 min |
| 2. Construire l'application Android | votre ordinateur + expo.dev | 40 min (dont 15 à 30 min d'attente) |
| 3. Tester sur le téléphone | votre téléphone Android | 20 min |

**Règle de sécurité** : les mots de passe et les clés secrètes ne se collent que dans Render ou dans Supabase, jamais dans le chat ni dans le code. Une seule clé peut être partagée sans risque : la clé **publishable / anon** de Supabase, qui est faite pour être dans l'application.

---

## Étape 1 : mettre l'API en ligne sur Render

L'offre gratuite de Render suffit pour les tests et la soutenance. Limite : sans visite pendant 15 minutes, le serveur s'endort, et la requête suivante attend environ une minute qu'il se réveille. Avant une démonstration, ouvrez une première fois `…/health` pour le réveiller.

1. Allez sur [render.com](https://render.com), puis **Get Started** et **GitHub** : connectez-vous avec votre compte GitHub `gaye19392-cpu`.
2. Autorisez Render à lire le dépôt **app-commercants**.
3. Dans le tableau de bord, cliquez sur **New +**, puis **Blueprint**, et choisissez le dépôt `app-commercants`. Render lit le fichier `render.yaml` et prépare le service `mon-commerce-api`.
4. Render demande 4 valeurs :

| Variable | Où la trouver |
|---|---|
| `DATABASE_URL` | Supabase, bouton **Connect** en haut de la page, puis **Transaction pooler**. Copiez l'adresse qui commence par `postgresql://postgres.pybmbhpjxffwqkdbpfnh:` et se termine par `:6543/postgres`, puis remplacez `[YOUR-PASSWORD]` par le mot de passe de la base. ⚠️ Si le mot de passe contient `@`, `#`, `/`, `:` ou `?`, remplacez ces caractères par `%40`, `%23`, `%2F`, `%3A` et `%3F`. |
| `SUPABASE_URL` | `https://pybmbhpjxffwqkdbpfnh.supabase.co` |
| `SUPABASE_JWT_SECRET` | Supabase, puis **Project Settings** et **JWT Keys**. Si la clé utilisée (« current key ») est de type **Legacy JWT secret**, copiez ce secret ici. Si elle est de type **ECC** ou **RSA**, laissez la case vide. |
| `PUBLIC_BASE_URL` | `https://mon-commerce-api.onrender.com`. Si Render donne une autre adresse à l'étape suivante, revenez corriger cette valeur. |

5. Cliquez sur **Apply**. La construction prend 5 à 10 minutes.
6. Ouvrez l'adresse du service suivie de `/health`, par exemple `https://mon-commerce-api.onrender.com/health`. Vous devez voir : `{"status":"ok","environment":"production"}`.

Si la page affiche une erreur, ouvrez l'onglet **Logs** du service sur Render et envoyez une capture des dernières lignes.

**Vérifier la base** : ouvrez `…/health/db`. La page affiche l'adresse de la base (jamais l'utilisateur ni le mot de passe) et le résultat : `"kind":"pooler","status":"ok"` quand tout va bien.

| `status` | Cause | Correction |
|---|---|---|
| `OSError` (Network is unreachable), `"kind":"direct"` | adresse « Direct » `db.….supabase.co:5432` | prendre l'adresse **Transaction pooler** (`…pooler.supabase.com:6543`) |
| `InternalServerError`, `"host":"postgres.…"` | caractère `/`, `#` ou `?` dans le mot de passe | mot de passe en lettres et chiffres seulement |
| `InvalidPasswordError` | mot de passe différent de celui de Supabase | **Reset database password**, puis coller le même mot de passe dans Render |

Après chaque modification sur la page **Environment** de Render, cliquez sur **Save, rebuild and deploy**. Pour installer une nouvelle version du code : **Manual Deploy**, puis **Deploy latest commit**.

### Variante : Render est lié à un autre compte GitHub

Le dépôt est public : Render peut le lire sans connexion GitHub.

1. **New +**, puis **Web Service**, onglet **Public Git Repository**. Collez `https://github.com/gaye19392-cpu/app-commercants` et cliquez sur **Connect**.
2. Remplissez : **Name** `mon-commerce-api`, **Language** `Docker`, **Region** `Frankfurt`, **Root Directory** vide, **Instance Type** `Free`.
3. **Advanced** : **Dockerfile Path** `./backend/Dockerfile`, **Docker Build Context Directory** `./backend`, **Health Check Path** `/health`.
4. **Environment Variables** : les 4 valeurs du tableau ci-dessus, plus `ENVIRONMENT` = `production`, `SMS_PROVIDER` = `log` et `RATE_LIMIT_STORAGE_URI` = `memory://`.
5. **Deploy Web Service**, puis vérifiez `/health` comme à l'étape 6.

Sans connexion GitHub, Render ne se met pas à jour tout seul : après une nouvelle version, ouvrez le service et cliquez sur **Manual Deploy**, puis **Deploy latest commit**.

---

## Étape 2 : construire l'application Android (fichier APK)

### 2.1 Installer les outils sur votre ordinateur (une seule fois)

- **Node.js** version LTS : [nodejs.org](https://nodejs.org).
- **Git** : [git-scm.com](https://git-scm.com).
- Un compte gratuit sur [expo.dev](https://expo.dev).

### 2.2 Vérifier les valeurs de l'application

Dans `mobile/eas.json`, le profil `preview` doit contenir :
- `EXPO_PUBLIC_SUPABASE_URL` : `https://pybmbhpjxffwqkdbpfnh.supabase.co` (déjà rempli) ;
- `EXPO_PUBLIC_SUPABASE_ANON_KEY` : la clé **publishable** (ou **anon**), dans Supabase, **Project Settings** puis **API Keys** ;
- `EXPO_PUBLIC_API_URL` : l'adresse Render suivie de `/api/v1`.

### 2.3 Lancer la construction

Ouvrez un terminal (PowerShell sur Windows) et tapez ces commandes une par une :

```bash
git clone https://github.com/gaye19392-cpu/app-commercants.git
```

```bash
cd app-commercants/mobile
```

```bash
npm install
```

```bash
npx eas-cli@latest login
```

```bash
npx eas-cli@latest build --platform android --profile preview
```

Pendant la première construction, EAS pose des questions :
- **Create an EAS project?** : `Y`. Si EAS dit qu'il ne peut pas écrire le `projectId` dans `app.config.ts`, copiez l'identifiant affiché et envoyez-le : il sera ajouté au projet.
- **Android application id** : acceptez `sn.moncommerce.app`.
- **Generate a new Android Keystore?** : `Y`. EAS garde la clé de signature en sécurité.

La construction se fait dans le cloud d'Expo : 15 à 30 minutes d'attente avec l'offre gratuite. À la fin, EAS affiche un **lien et un QR code**.

### 2.4 Installer sur le téléphone

1. Scannez le QR code avec le téléphone, ou ouvrez le lien.
2. Téléchargez l'APK et ouvrez-le.
3. Android demande d'autoriser l'installation d'applications de cette source : acceptez pour le navigateur utilisé.

---

### 2.5 Tester sur un iPhone (sans compte Apple Developer)

L'APK ne fonctionne que sur Android. Sur iPhone, l'application de test **Expo Go** (App Store, gratuite) ouvre le projet depuis l'ordinateur :

1. Dans `mobile/`, créez le fichier `.env` avec `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` (clé publishable), `EXPO_PUBLIC_API_URL` (adresse Render suivie de `/api/v1`) et `EXPO_PUBLIC_DEMO=1`.
2. Lancez `npx expo start --go --tunnel`. Si le terminal affiche « Using development build », appuyez sur `s`.
3. Scannez le QR code avec l'appareil photo de l'iPhone, puis « Ouvrir dans Expo Go ». Le terminal doit rester ouvert pendant le test.

Dans Expo Go, la connexion Google n'est pas disponible (module natif) : utilisez le numéro de test. Une vraie application iPhone (TestFlight, App Store) demande un compte Apple Developer (99 $ par an).

## Étape 3 : tester

Prérequis : le numéro de test réservé à la revue (privé, voir [publication.md](publication.md)) est enregistré dans Supabase (**Authentication**, puis **Sign In / Providers**, puis **Phone**).

| # | Action | Résultat attendu |
|---|---|---|
| 1 | Ouvrir l'application, choisir « Français », puis « Continuer » | Écran de connexion |
| 2 | « Continuer avec mon numéro », taper le numéro de test, puis « Recevoir le code » | Écran du code (aucun SMS n'arrive, c'est normal) |
| 3 | Taper le code de ce numéro de test | Création du code secret |
| 4 | Choisir un code secret, le confirmer, puis choisir le mode, la priorité, suivre le tutoriel et créer la boutique | Accueil de la boutique |
| 5 | Supabase, **Table Editor**, tables `users` et `shops` | Votre profil et votre boutique sont là |
| 6 | « Nouvelle vente », `2500`, « Enregistrer la vente » | Bandeau « Vente enregistrée » ; « Synchronisé » s'affiche sous le titre peu après |
| 7 | Supabase, table `sales` | La vente de 2 500 F est là |
| 8 | Activer le **mode avion**, puis faire une vente | « Enregistré sur le téléphone » ou « Hors ligne · 1 en attente » |
| 9 | Désactiver le mode avion | « Synchronisé », et la vente apparaît dans Supabase |
| 10 | Fermer l'application 2 minutes, puis la rouvrir | Le code secret est demandé |
| 11 | Plus, « Ma boutique en ligne », activer « Boutique visible par tous », puis « Voir ma page » | La page publique s'ouvre dans le navigateur |
| 12 | Plus, « Annuaire », « Chercher près de moi » | Votre boutique apparaît si vous avez enregistré votre position |

Notez ce qui ne marche pas : faites une capture d'écran et indiquez le numéro de la ligne. Si l'application se ferme toute seule, notez ce que vous faisiez juste avant.

### Ce qui ne marchera pas encore, et c'est normal

- **Google et Apple** : leur configuration demande Google Cloud et un compte Apple Developer (voir [connexion-google-apple.md](connexion-google-apple.md)). Utilisez le numéro de test.
- **Les vrais SMS** (code de connexion pour un vrai numéro, rappels de dettes) : il faut brancher l'API SMS d'Orange, voir [sms.md](sms.md).
- **Les rappels automatiques** : le worker n'est pas déployé, car c'est un service payant chez Render. Le passage « en retard » se fait quand même sur le téléphone.
