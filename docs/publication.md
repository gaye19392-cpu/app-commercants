# Publier l'application sur Google Play et l'App Store

## Google Play, pas à pas

Textes à copier, réponses aux formulaires et visuels : **[store/google-play/fiche.md](../store/google-play/fiche.md)** (icône, image de présentation et captures dans le même dossier).

### Avant de commencer (à faire une seule fois)

| # | Quoi | Où | Pourquoi |
|---|---|---|---|
| 1 | Vrais SMS de connexion | Orange + Supabase ([sms.md](sms.md)) | Sans eux, personne ne peut créer de compte |
| 2 | Ne garder qu'**un** numéro de test, réservé à la revue, avec un code au hasard | Supabase › Phone | `77 123 45 67 / 123456` est connu de tous (fiche, § 6) |
| 3 | `SUPPORT_EMAIL` (et `SUPPORT_WHATSAPP`) | Render › Environment | Affichés sur les pages confidentialité et suppression du compte, exigées par Google |
| 4 | Base Supabase à jour (`migration_0006_moderation.sql`) | Supabase › SQL Editor | Bloquer et signaler une personne |
| 5 | Paiement en ligne : **PayTech en production** (`PAYTECH_ENV=prod`), **ou** retirer les clés PayTech de Render | Render | En mode test, PayTech ne débite que 100 à 150 F : de vraies commandes seraient payées à ce prix |
| 6 | Firebase pour les notifications Android | [notifications.md](notifications.md) | Sinon les notifications n'arrivent pas sur Android |
| 7 | Offre payante de Render (environ 7 $ par mois) | Render | Le serveur gratuit s'endort, et le premier SMS de connexion échoue |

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

EAS produit un fichier **`.aab`** (15 à 30 minutes). Téléchargez-le depuis le lien affiché.

Dans la Play Console : **Tester et publier › Tests › Test interne › Créer une release**, acceptez la **signature des applications par Google Play**, déposez le fichier `.aab`, collez les notes de version (fiche, § 5), puis **Enregistrer**, **Examiner la release**, **Lancer le déploiement**. Ajoutez votre adresse dans l'onglet **Testeurs** et installez l'application depuis le lien de test.

Les versions suivantes peuvent partir directement de votre PC (après avoir créé une clé de compte de service, voir la documentation EAS Submit) :

```bash
npx eas-cli@latest submit --platform android --profile production
```

### Étape 4 : test fermé (compte personnel seulement)

**Tests › Test fermé** : créez une liste d'au moins **12 testeurs** (adresses Gmail de commerçants, amis, famille), envoyez-leur le lien d'inscription, et gardez-les inscrits **14 jours de suite**. Ensuite, **Tableau de bord › Demander l'accès à la production** : Google pose quelques questions sur le test (répondez honnêtement : nombre de testeurs, retours reçus, corrections faites).

### Étape 5 : production

**Production › Créer une release** : reprenez la même version, pays **Sénégal**, puis **Envoyer pour examen**. L'examen de Google prend en général de quelques heures à quelques jours. Vous recevez un e-mail quand l'application est en ligne.

## App Store (iPhone)

| Quoi | Où | Coût |
|---|---|---|
| Compte Apple Developer | developer.apple.com/programs | 99 $ par an |

Construire et envoyer :

```bash
npx eas-cli@latest build --platform ios --profile production
```

```bash
npx eas-cli@latest submit --platform ios --profile production
```

La version arrive dans App Store Connect › TestFlight. Textes : les mêmes que pour Google Play (catégorie **Économie et entreprise**, 17+ à cause des discussions entre utilisateurs). Formulaire « Confidentialité » : mêmes données que la sécurité des données de Google, et « Data Not Used to Track You ».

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
