# Publier l'application sur Google Play et l'App Store

## 1. Prérequis

| Quoi | Où | Coût |
|---|---|---|
| Compte Google Play Console | play.google.com/console | 25 $ une seule fois |
| Compte Apple Developer | developer.apple.com/programs | 99 $ par an |
| Les 3 actions « élevées » de [securite.md](securite.md) | Supabase et Render | — |
| Un vrai fournisseur de SMS (Orange, voir [sms.md](sms.md)) | developer.orange.com, Supabase › Authentication › Hooks, Render | quelques centimes par SMS |

Pages publiques déjà en ligne (à indiquer dans les formulaires des stores) :
- Politique de confidentialité : `https://mon-commerce-api.onrender.com/confidentialite`
- Suppression du compte : `https://mon-commerce-api.onrender.com/suppression-compte`

Dans Render, ajoutez `SUPPORT_WHATSAPP` (ex. `+221770000000`) et/ou `SUPPORT_EMAIL` : ils apparaissent sur ces pages et Google l'exige pour la suppression de compte.

## 2. Construire les versions de production

Dans `mobile/` :

```bash
npx eas-cli@latest build --platform android --profile production
```

```bash
npx eas-cli@latest build --platform ios --profile production
```

Android produit un fichier `.aab` (format exigé par Google Play). iOS demande de se connecter au compte Apple Developer ; EAS crée les certificats.

## 3. Envoyer aux stores

```bash
npx eas-cli@latest submit --platform android --profile production
```

```bash
npx eas-cli@latest submit --platform ios --profile production
```

Google Play : la toute première version doit être téléversée **à la main** dans la Play Console (Tests internes), ensuite `eas submit` fonctionne avec une clé de compte de service. Apple : la version arrive dans App Store Connect › TestFlight.

## 4. Fiche de l'application (texte prêt à coller)

**Nom** : Mon Commerce – ventes et dettes

**Description courte (80 caractères)** : Ventes, dettes, stock et bénéfice de votre boutique, même sans internet.

**Description complète** :

> Mon Commerce aide les petits commerçants du Sénégal à tenir leurs comptes simplement, en français et bientôt en wolof.
>
> • Notez une vente en 2 touches : espèces, Wave, Orange Money ou crédit.
> • Voyez votre vrai bénéfice du jour, de la semaine et du mois.
> • Carnet de dettes : qui vous doit combien, rappels polis sur WhatsApp.
> • Stock : alertes avant la rupture, marge par produit.
> • Reçus PDF à partager sur WhatsApp.
> • Boutique en ligne : une page avec vos produits et un bouton « Commander sur WhatsApp ».
> • Tontine, score de confiance, achats groupés, formations audio, badges et objectifs.
>
> Tout fonctionne sans internet : vos données se synchronisent dès que le réseau revient. Votre code secret protège l'application. Vos données vous appartiennent : exportez-les ou supprimez votre compte à tout moment.

**Catégorie** : Business (Google) / Économie et entreprise (Apple). **Public** : 18 ans et plus. **Publicité** : aucune.

**Captures d'écran** (au moins 2, téléphone, portrait) : accueil, nouvelle vente, carnet de dettes, stock, reçu, boutique en ligne. Le mode démonstration fournit des données d'exemple réalistes.

## 5. Formulaire « Sécurité des données » (Google) et « Confidentialité » (Apple)

| Données | Collectées | Usage | Partagées |
|---|---|---|---|
| Nom, e-mail, numéro de téléphone | Oui | Compte, connexion | Non |
| Position approximative | Oui, facultatif | Annuaire des boutiques | Non (arrondie, publique seulement si la boutique est rendue visible) |
| Informations financières (ventes, dépenses, dettes) | Oui | Fonctionnement de l'application | Non |
| Contacts (nom et numéro des clients saisis) | Oui | Rappels de dettes | Non |
| Photos | Non (restent sur le téléphone) | — | — |
| Identifiants de l'appareil | Oui (identifiant d'installation) | Synchronisation | Non |

- Données chiffrées en transit : **oui** (HTTPS).
- L'utilisateur peut demander la suppression : **oui**, dans l'application et sur `/suppression-compte`.
- Pas de suivi publicitaire (Apple : « Data Not Used to Track You »).

## 6. Revue Apple et Google : points d'attention

- **Compte de test pour les testeurs** : dans « Notes pour la revue », indiquez « Bouton *Essayer sans compte (démonstration)* sur l'écran de connexion », et un numéro de test temporaire avec son code (créé dans Supabase, supprimé après la revue).
- **Connexion avec Apple** : obligatoire sur iPhone dès qu'on propose Google. Elle est déjà présente.
- **Suppression du compte dans l'application** : obligatoire (Apple 5.1.1(v)) ; c'est fait (Plus › Supprimer mon compte).
- **Paiement du premium** : les stores imposent leur propre système de paiement (Google Play Billing, achats intégrés Apple) pour un abonnement vendu dans l'application. Les versions des stores n'affichent donc **aucun bouton de paiement** : seuls la formule en cours et l'essai gratuit sont visibles. Le bouton « Payer par Wave ou Orange Money » n'existe que dans l'APK de test (`EXPO_PUBLIC_EXTERNAL_PAYMENT=1`). Pour vendre le premium dans les stores, il faudra brancher Google Play Billing et les achats intégrés Apple (par exemple avec RevenueCat).
- **Mode démonstration** : il reste disponible en production. C'est utile aux testeurs et aux commerçants qui veulent essayer avant de créer un compte.

## 7. Activer le premium après un paiement (hors stores)

Sur Render, onglet **Shell** (offre payante), ou en local avec `DATABASE_URL` de production :

```bash
uv run python -m app.scripts.premium +221771234567 12 wave REFERENCE-DU-PAIEMENT
```
