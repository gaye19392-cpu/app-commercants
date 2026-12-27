# Configurer la connexion Google, Apple et téléphone

Ce guide suit l'ordre à respecter. Prévoyez environ 1 heure. Aucune clé secrète ne va dans l'application mobile : seulement des identifiants publics, dans `mobile/.env`.

## 0. Ce qu'il faut avant de commencer

- Le projet Supabase (déjà créé) et la base installée (`supabase/schema_initial.sql`, déjà fait).
- Un compte [Expo](https://expo.dev) (gratuit) pour construire l'application avec EAS.
- Un compte Google (pour Google Cloud, gratuit).
- Pour iPhone uniquement : un compte Apple Developer (99 $ par an).

## 1. Connexion par numéro de téléphone (la plus simple pour tester)

1. Supabase → **Authentication** → **Sign In / Providers** → **Phone** → activer.
2. Choisir un fournisseur de SMS (Twilio, MessageBird, Vonage, Textlocal) et coller ses identifiants. **Les SMS sont payants.**
3. **Pour la démonstration, sans payer de SMS** : dans la même page, renseignez **un** numéro de test au format `221XXXXXXXXX=CODE` (numéro inutilisé, code de 6 chiffres au hasard). Ce numéro recevra toujours ce code, sans aucun SMS envoyé. Ne l'écrivez pas dans le dépôt, qui est public : il sert aussi aux testeurs de Google et d'Apple ([publication.md](publication.md)).

## 2. Connexion Google

### 2.1 Google Cloud

1. Allez sur [console.cloud.google.com](https://console.cloud.google.com), puis créez un projet « Mon Commerce ».
2. **API et services** → **Écran de consentement OAuth** : type « Externe », nom de l'application, e-mail de contact.
3. **Identifiants** → **Créer des identifiants** → **ID client OAuth**, trois fois :

| Type | Ce qu'il faut renseigner | Où va l'identifiant |
|---|---|---|
| **Application Web** | rien de plus | `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, et dans Supabase (ID et secret) |
| **Android** | nom du package `sn.moncommerce.app` + empreinte **SHA-1** (voir 2.2) | rien à copier |
| **iOS** | bundle ID `sn.moncommerce.app` | `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`, et son « schéma d'URL iOS » dans `EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME` |

### 2.2 Empreinte SHA-1 Android

Les builds EAS signent l'application avec une clé gérée par Expo. Pour afficher son empreinte :

```bash
cd mobile && npx eas-cli@latest credentials -p android
```

Copiez la ligne **SHA1 Fingerprint** dans l'identifiant Android de Google Cloud. Pour la version publiée sur Google Play, ajoutez aussi l'empreinte SHA-1 indiquée par la Play Console (Intégrité de l'application).

### 2.3 Supabase

Supabase → **Authentication** → **Sign In / Providers** → **Google** :
- activer ;
- **Client ID** : l'ID client *Web*, puis, séparés par des virgules, les ID clients Android et iOS ;
- **Client Secret** : le secret du client *Web* ;
- cocher **Skip nonce check** (nécessaire pour la connexion Google native sur iOS).

## 3. Connexion Apple (iPhone)

1. [developer.apple.com](https://developer.apple.com) → **Identifiers** → votre App ID `sn.moncommerce.app` → cocher **Sign In with Apple**. EAS peut aussi le faire automatiquement au premier build iOS.
2. Supabase → **Authentication** → **Sign In / Providers** → **Apple** → activer → dans **Client IDs**, mettez le bundle ID `sn.moncommerce.app`. Pour la connexion native, pas besoin de clé secrète Apple.
3. Apple n'envoie le nom de l'utilisateur qu'à la toute première connexion : l'application l'enregistre aussitôt.

## 4. Les identifiants publics de l'application

1. Supabase → **Project Settings** → **API** : copiez l'**URL du projet** et la clé **anon / publishable** (jamais la clé `service_role`).
2. Créez `mobile/.env` à partir de `mobile/.env.example` et remplissez-le.
3. **Adresse de l'API** (`EXPO_PUBLIC_API_URL`) : le téléphone doit pouvoir joindre le backend. Deux possibilités :
   - **en ligne** (recommandé) : déployer le backend avec Docker chez un hébergeur en HTTPS (Render, Railway, Fly.io…) ;
   - **en local** : lancer `docker compose up` sur votre PC, puis utiliser un tunnel HTTPS (par exemple `cloudflared tunnel --url http://localhost:8000`), car Android refuse le HTTP non chiffré.
4. Dans le `.env` du backend : `SUPABASE_URL` (même URL). Les jetons sont vérifiés avec les clés publiques du projet : aucun secret à copier.

## 5. Construire et installer l'application de test

Une « development build » est nécessaire : Expo Go ne contient pas les modules Google et Apple.

```bash
cd mobile && npm install
```

```bash
npx eas-cli@latest build --profile development --platform android
```

À la fin, EAS donne un lien et un QR code pour installer l'APK sur le téléphone. Ensuite :

```bash
npx expo start --dev-client
```

Pour un iPhone, même chose avec `--platform ios` (compte Apple Developer requis).

## 6. Vérifications

- [ ] « Continuer avec mon numéro » avec le numéro de test accepte son code et ouvre la création du code secret.
- [ ] « Continuer avec Google » ouvre la liste des comptes Google du téléphone.
- [ ] Sur iPhone, « Se connecter avec Apple » apparaît et fonctionne.
- [ ] Dans Supabase → **Authentication** → **Users**, l'utilisateur apparaît. Dans **Table Editor** → `users`, son profil apparaît aussi.
- [ ] Après la création de la boutique, en mode avion, l'application s'ouvre avec le code secret.

## Mode démonstration (soutenance)

Avec `EXPO_PUBLIC_DEMO=1` (déjà activé dans les profils `development` et `preview` d'EAS), l'écran de connexion propose **Mode démonstration**. L'application s'ouvre alors avec les données des maquettes (Boutique Moussa), sans compte ni internet. Ce mode n'existe pas dans le profil `production`.
