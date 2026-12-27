# Publier l'application sur Google Play et l'App Store

## Google Play, pas à pas

Textes à copier, réponses aux formulaires et visuels : **[store/google-play/fiche.md](../store/google-play/fiche.md)** (icône, image de présentation et captures dans le même dossier).

### Avant de commencer (à faire une seule fois)

| # | Quoi | Où | Pourquoi | État au 27/12 |
|---|---|---|---|---|
| 1 | Vrais SMS de connexion | Orange + Supabase ([sms.md](sms.md)) | Sans eux, personne ne peut créer de compte par téléphone (Google reste possible) | En attente d'Orange (nom « MonCommerce » chez Free et Expresso) |
| 2 | Ne garder qu'**un** numéro de test, réservé à la revue, avec un code au hasard | Supabase › Phone | L'ancien numéro de démonstration était connu de tous (fiche, § 6) | Fait (27/12) : ancien numéro supprimé, un seul numéro de revue avec un code au hasard. Il n'est écrit nulle part dans le dépôt : à recopier seulement dans la Play Console (et chez Apple) |
| 3 | `SUPPORT_EMAIL` (et `SUPPORT_WHATSAPP`) | Render › Environment | Affichés sur les pages confidentialité et suppression du compte, exigées par Google | Pages en ligne (vérifiées) |
| 4 | Base Supabase à jour | Supabase | Toutes les fonctions de l'application | Fait (version 0024) |
| 5 | Paiement en ligne : **PayTech en production** (`PAYTECH_ENV=prod`), **ou** retirer les clés PayTech de Render | Render | En mode test, PayTech ne débite que 100 à 150 F : de vraies commandes seraient payées à ce prix | Fait : paiement en ligne coupé (`ONLINE_PAYMENTS_ENABLED=false`, clés gardées), commandes payées à la livraison. Pour le rallumer : compte PayTech activé, `PAYTECH_ENV=prod`, puis `ONLINE_PAYMENTS_ENABLED=true` |
| 6 | Firebase pour les notifications Android (fichier `GOOGLE_SERVICES_JSON` dans EAS) | [notifications.md](notifications.md) | Sinon les notifications n'arrivent pas sur Android | Fait (fichier et clé FCM V1 dans EAS, clé de signature Android créée) |
| 7 | Offre payante de Render (Starter, environ 7 $ par mois) | Render › mon-commerce-api › Settings › Instance Type | Le serveur gratuit s'endort après 15 minutes : la première connexion prend près d'une minute et le premier SMS de connexion peut échouer | Fait (offre Starter 0.5c-512mb depuis le 27/12) |

### Étape 1 : créer le compte développeur (25 $, une seule fois)

1. https://play.google.com/console, connectez-vous avec le compte Google qui gardera l'application.
2. Type de compte :
   - **Organisation** si votre entreprise est enregistrée (NINEA, RCCM) : il faut un numéro **D-U-N-S** (gratuit, à demander à Dun & Bradstreet, compter quelques jours). Avantage : pas de test obligatoire de 14 jours.
   - **Personnel** sinon : plus rapide, mais Google impose un **test fermé avec au moins 12 testeurs pendant 14 jours** avant la publication (étape 4).
3. Payez les 25 $ et vérifiez votre identité (pièce d'identité). Google peut aussi demander de confirmer un téléphone Android avec l'application Play Console.

### Étape 2 : créer l'application

**Toutes les applications › Créer une application** : nom `Mon Commerce : ventes, dettes`, langue **français**, **Application**, **Gratuite**, acceptez les déclarations.

Remplissez ensuite, dans le **Tableau de bord**, chaque rubrique avec [fiche.md](../store/google-play/fiche.md) : fiche principale, visuels, règles de confidentialité, accès à l'application, annonces, classification, public cible, fonctionnalités financières, sécurité des données.

### Étape 3 : construire la version et l'envoyer en test interne

Dans `mobile/`, sur votre PC :

```bash
npx eas-cli@latest build --platform android --profile production
```

Si EAS demande « Generate a new Android Keystore? », répondez **oui** : EAS garde cette clé de signature (ne la supprimez jamais, elle sert à toutes les mises à jour). Si vos versions de test (`preview`) en ont déjà une, EAS réutilise la même.

EAS produit un fichier **`.aab`** (15 à 30 minutes). Téléchargez-le depuis le lien affiché. Le numéro de version (versionCode) augmente tout seul à chaque construction.

Dans la Play Console : **Tester et publier › Tests › Test interne › Créer une release**, acceptez la **signature des applications par Google Play**, déposez le fichier `.aab`, collez les notes de version (fiche, § 5), puis **Enregistrer**, **Examiner la release**, **Lancer le déploiement**. Ajoutez votre adresse dans l'onglet **Testeurs** et installez l'application depuis le lien de test.

Les versions suivantes peuvent partir directement de votre PC (après avoir créé une clé de compte de service, voir la documentation EAS Submit) :

```bash
npx eas-cli@latest submit --platform android --profile production
```

### Étape 4 : test fermé (compte personnel seulement)

**Tests › Test fermé** : créez une liste d'au moins **12 testeurs** (adresses Gmail de commerçants, amis, famille), envoyez-leur le lien d'inscription, et gardez-les inscrits **14 jours de suite**. Ensuite, **Tableau de bord › Demander l'accès à la production** : Google pose quelques questions sur le test (répondez honnêtement : nombre de testeurs, retours reçus, corrections faites).

### Étape 5 : production

**Production › Créer une release** : reprenez la même version, pays **Sénégal**, puis **Envoyer pour examen**. L'examen de Google prend en général de quelques heures à quelques jours. Vous recevez un e-mail quand l'application est en ligne.

## App Store (iPhone), pas à pas

Textes à copier et réponses aux formulaires : **[store/app-store/fiche.md](../store/app-store/fiche.md)** (captures 1290 × 2796 dans le même dossier). **Pas besoin de Mac** : EAS construit l'application dans le cloud, depuis votre PC Windows.

### Avant de commencer

Les points 1 à 3 du tableau Google Play (SMS, numéro de revue, `SUPPORT_EMAIL`) valent aussi pour Apple. En plus :

| # | Quoi | Où |
|---|---|---|
| 1 | Activer **Apple** dans Supabase, Client IDs = `sn.moncommerce.app` | Supabase › Authentication › Sign In / Providers ([connexion-google-apple.md](connexion-google-apple.md), § 3) |
| 2 | Vérifier que `moncommerce://auth/callback` est dans **Redirect URLs** | Supabase › Authentication › URL Configuration (connexion Google sur iPhone, par la page sécurisée) |

### Étape 1 : compte Apple Developer (99 $ par an)

1. Sur votre iPhone, installez l'application **Apple Developer**, connectez-vous avec votre identifiant Apple, puis **Compte › Rejoindre l'Apple Developer Program**. Apple vérifie votre identité avec votre pièce d'identité, et vous payez par carte dans l'application. C'est le chemin le plus simple.
2. Autre possibilité : https://developer.apple.com/programs/enroll depuis le PC.
3. **Particulier** ou **organisation** : comme pour Google, une organisation demande un numéro **D-U-N-S**. En particulier, c'est votre nom qui apparaît comme vendeur sur l'App Store.
4. L'activation prend de quelques heures à 2 jours. Vous recevez un e-mail « Welcome to the Apple Developer Program ».

L'identifiant Apple doit avoir la **double authentification** activée (Réglages de l'iPhone › votre nom › Connexion et sécurité).

### Étape 2 : construire l'application

Dans `mobile/`, sur votre PC :

```bash
npx eas-cli@latest build --platform ios --profile production
```

EAS pose quelques questions la première fois. Répondez **oui** à chacune :

- « Do you want to log in to your Apple account? » : **oui**, puis tapez **vous-même** votre identifiant Apple, votre mot de passe et le code à 6 chiffres reçu sur l'iPhone. Ils restent sur votre PC, ne les écrivez nulle part ailleurs.
- Création de l'identifiant `sn.moncommerce.app`, du certificat de distribution et du profil : **oui** (EAS active aussi « Sign In with Apple » sur l'identifiant).
- « Set up Push Notifications? » : **oui** (EAS crée la clé de notifications et la garde).

La construction prend 15 à 30 minutes. Le résultat est un fichier `.ipa`.

### Étape 3 : créer l'app dans App Store Connect

https://appstoreconnect.apple.com › **Apps** › **+** › **Nouvelle app**. Remplissez avec la fiche, § 1 (le Bundle ID `sn.moncommerce.app` apparaît dans la liste après l'étape 2).

### Étape 4 : envoyer la version et la tester avec TestFlight

```bash
npx eas-cli@latest submit --platform ios --profile production
```

Choisissez le build de l'étape 2. EAS se connecte à votre compte Apple (identifiant, mot de passe et code tapés par vous) et crée une clé d'API App Store Connect qu'il garde pour les fois suivantes.

Après 10 à 30 minutes, la version apparaît dans **App Store Connect › votre app › TestFlight**. Installez l'application **TestFlight** sur votre iPhone, ajoutez-vous dans **Test interne**, et essayez l'application : connexion par téléphone, Apple et Google, mode démonstration, notifications.

### Étape 5 : remplir la fiche et envoyer à Apple

Dans App Store Connect, remplissez avec la fiche, § 2 à 8 :

1. **Informations sur l'app** : sous-titre, catégorie.
2. **Confidentialité de l'app** : URL et types de données (§ 5), puis **Publier**.
3. **Prix et disponibilité** : gratuit, Sénégal.
4. **Page de la version 1.0** : captures, texte promotionnel, description, mots-clés, URL, puis **Build › +** pour choisir la version envoyée à l'étape 4.
5. **Classification par âge** et **Informations pour la vérification** (numéro de revue, notes en anglais).
6. **Ajouter pour vérification**, puis **Envoyer pour vérification**.

Apple répond en général en 1 à 3 jours. S'il refuse, le message dans **Centre de résolution** dit exactement quoi corriger : répondez-y ou envoyez une nouvelle version.

### Versions suivantes

```bash
npx eas-cli@latest build --platform ios --profile production --auto-submit
```

Le numéro de build augmente tout seul. Pour une nouvelle version visible des utilisateurs, changez aussi `version` dans `mobile/app.config.ts` (par exemple `1.0.1`).

### Ce qui est déjà prêt dans l'application

- **Connexion avec Apple** : présente (obligatoire quand on propose Google).
- **Connexion Google** : passe par la page sécurisée de Google. Pour la fenêtre native de Google, créez un client OAuth **iOS** (Google Cloud › Identifiants, Bundle ID `sn.moncommerce.app`), puis ajoutez dans `mobile/eas.json` › `production` › `env` son Client ID (`EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`) et son schéma `com.googleusercontent.apps.…` (`EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME`). Ajoutez aussi ce Client ID dans Supabase › Google › Client IDs. C'est facultatif.
- **Suppression du compte** dans l'application (Plus › Réglages).
- **Aucun achat dans l'application sur iPhone** : ni prix ni bouton de paiement du Premium (règle 3.1.1 d'Apple). Le Premium payé ailleurs reste actif sur iPhone.
- **Chiffrement** : déclaré (pas de question à chaque version).
- **iPhone seulement** : pas de version iPad, donc pas de captures iPad à fournir.

## Revue Apple et Google : points d'attention

- **Compte de test pour les testeurs** : dans « Notes pour la revue », indiquez « Bouton *Essayer sans compte (démonstration)* sur l'écran de connexion », et un numéro de test temporaire avec son code (créé dans Supabase, supprimé après la revue).
- **Connexion avec Apple** : obligatoire sur iPhone dès qu'on propose Google. Elle est déjà présente.
- **Suppression du compte dans l'application** : obligatoire (Apple 5.1.1(v)) ; c'est fait (Plus › Supprimer mon compte).
- **Paiement du premium** : les stores imposent leur propre système de paiement (Google Play Billing, achats intégrés Apple) pour un abonnement vendu dans l'application. Les versions des stores n'affichent donc **aucun bouton de paiement** : seuls la formule en cours et l'essai gratuit sont visibles. Le bouton « Payer par Wave ou Orange Money » n'existe que dans l'APK de test (`EXPO_PUBLIC_EXTERNAL_PAYMENT=1`). Pour vendre le premium dans les stores, il faudra brancher Google Play Billing et les achats intégrés Apple (par exemple avec RevenueCat).
- **Contenus créés par les utilisateurs** (annonces, discussions) : Google et Apple (règle 1.2) exigent de pouvoir signaler et bloquer. C'est fait : signaler une annonce, et dans une discussion « Bloquer » et « Signaler » une personne. Les signalements arrivent dans les tables `listing_reports` et `user_reports` : consultez-les régulièrement (Supabase › Table Editor) et retirez les annonces ou comptes abusifs.
- **Mode démonstration** : il reste disponible en production. C'est utile aux testeurs et aux commerçants qui veulent essayer avant de créer un compte.

## Activer le premium après un paiement (hors stores)

Sur Render, onglet **Shell** (offre payante), ou en local avec `DATABASE_URL` de production :

```bash
uv run python -m app.scripts.premium +221771234567 12 wave REFERENCE-DU-PAIEMENT
```
