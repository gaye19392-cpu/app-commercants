# Fiche App Store : tout ce qu'il faut copier-coller

Le guide pas à pas est dans [docs/publication.md](../../docs/publication.md#app-store-iphone-pas-à-pas). Ici : les textes et les réponses aux formulaires d'App Store Connect.

Langue principale : **français (France)**.

## 1. Nouvelle app (Apps › bouton « + » › Nouvelle app)

| Champ | Valeur |
|---|---|
| Plateformes | **iOS** |
| Nom | `Mon Commerce : ventes, dettes` (30 caractères au plus) |
| Langue principale | Français (France) |
| Identifiant de lot (Bundle ID) | `sn.moncommerce.app` (créé par EAS au premier build) |
| UGS (SKU) | `moncommerce-ios` (un code interne, jamais affiché) |
| Accès utilisateur | Accès complet |

## 2. Informations sur l'app

| Champ | Valeur |
|---|---|
| Sous-titre (30 caractères) | `Comptes de boutique hors ligne` |
| Catégorie principale | **Économie et entreprise** (Business) |
| Catégorie secondaire | Finance (facultatif) |
| Droits sur le contenu | « Ne contient pas de contenu de tiers » |

## 3. Page de la version (iOS App › 1.0)

**Texte promotionnel** (170 caractères, modifiable sans nouvelle version) :

```
Notez vos ventes en 2 touches, suivez qui vous doit combien et gardez l'œil sur votre stock. Même sans internet, en français et en wolof.
```

**Description** :

```
Mon Commerce aide les petits commerçants du Sénégal à tenir leurs comptes simplement, en français et en wolof.

VENTES ET BÉNÉFICE
• Notez une vente en 2 touches : espèces, Wave, Orange Money ou crédit.
• Notez vos dépenses et voyez ce que vous avez vraiment gagné aujourd'hui, cette semaine et ce mois-ci.

CARNET DE DETTES
• Qui vous doit combien, et depuis quand.
• Paiements partiels, retards signalés automatiquement.
• Rappels polis à envoyer par WhatsApp, et un plafond de crédit par client.

STOCK
• Alerte avant la rupture, marge gagnée sur chaque produit, dates de péremption.

REÇUS ET BOUTIQUE EN LIGNE
• Reçus, factures et devis en PDF à partager sur WhatsApp.
• Une page pour votre boutique, avec vos produits et un bouton « Commander sur WhatsApp ».
• Annuaire des commerces proches.

MARKETPLACE
• Achetez et vendez près de chez vous.
• Discutez avec le vendeur sans montrer votre numéro.
• Bloquez ou signalez une personne à tout moment.

ET AUSSI
• Suivi de tontine, score de confiance, achats groupés entre commerçants.
• Formations audio courtes, badges et objectifs pour progresser.

PENSÉ POUR VOUS
• Fonctionne sans internet : tout se synchronise quand le réseau revient.
• Gros boutons, textes lus à voix haute, français et wolof.
• Face ID ou votre code secret protègent l'application.
• Vos données vous appartiennent : exportez-les ou supprimez votre compte à tout moment.

Essayez sans créer de compte : le mode démonstration montre une boutique d'exemple.
```

**Mots-clés** (100 caractères au plus, séparés par des virgules, sans espace) :

```
caisse,comptabilité,dette,crédit,stock,boutique,vente,reçu,facture,wolof,Sénégal,Wave,Orange Money
```

| Champ | Valeur |
|---|---|
| URL d'assistance | `https://moncommerce.sn` (en attendant le domaine : `https://mon-commerce-site.onrender.com`) |
| URL marketing | la même |
| Copyright | `2026 Mon Commerce` |
| Version | `1.0.0` |

**Captures d'écran** : glissez les 6 fichiers de [`screenshots/`](screenshots) (1290 × 2796) dans la case **iPhone 6,9 pouces**. Apple s'en sert aussi pour les plus petits iPhone. Pas de captures iPad : l'application est réservée à l'iPhone.

**Notes de version** : rien à écrire pour la première version.

## 4. Informations pour la vérification de l'app (App Review)

- **Connexion requise** : cochez la case et indiquez le **numéro réservé à la revue** et son code (voir la fiche Google Play, § 6). Nom d'utilisateur = le numéro au format `77 xxx xx xx`, mot de passe = le code à 6 chiffres.
- **Coordonnées** : votre nom, `moncommerce.support@gmail.com` et votre téléphone (Apple ne l'affiche pas, il ne sert qu'à vous joindre).
- **Notes** (en anglais, les vérificateurs lisent l'anglais) :

```
Mon Commerce is a bookkeeping app for small shops in Senegal (sales, expenses, customer debts, stock). The interface is in French and Wolof.

Fastest way to review: on the sign-in screen, tap "Essayer sans compte (démonstration)". The whole app works with a sample shop, no account needed.

To test a real account: choose "Téléphone", enter the phone number above, then the 6-digit code above (no SMS is sent for this number). Sign in with Apple is also available.

Account deletion: Plus > Réglages > Supprimer mon compte.
Marketplace (user-generated content): users must accept the rules before posting; any listing or person can be reported or blocked from the listing or the chat. Reports go to our support team, which removes offending content and accounts.

The app sells no digital content on iOS. Marketplace orders are physical goods delivered by local sellers.
```

## 5. Confidentialité de l'app (App Privacy)

- **URL de la politique de confidentialité** : `https://mon-commerce-api.onrender.com/confidentialite`
- **Collectez-vous des données ?** Oui.
- Pour **chaque** type ci-dessous : **lié à l'identité de l'utilisateur : Oui**, **utilisé pour le suivi (tracking) : Non**, finalité : **Fonctionnalités de l'app** (et **Gestion du compte** quand c'est indiqué).

| Catégorie Apple | Type | Pourquoi |
|---|---|---|
| Coordonnées | **Nom** | Nom du commerçant et de la boutique |
| Coordonnées | **Adresse e-mail** | Connexion Apple (gestion du compte) |
| Coordonnées | **Numéro de téléphone** | Connexion par SMS (gestion du compte), commandes |
| Informations financières | **Autres informations financières** | Ventes, dépenses, dettes de la boutique |
| Localisation | **Localisation approximative** | Annuaire des boutiques, si le commerçant le choisit |
| Contenu utilisateur | **Photos ou vidéos** | Photos des annonces et des produits |
| Contenu utilisateur | **Autre contenu de l'utilisateur** | Annonces et discussions de la marketplace, clients saisis |
| Achats | **Historique des achats** | Commandes de la marketplace |
| Identifiants | **Identifiant de l'utilisateur** | Synchronisation entre appareils |
| Identifiants | **Identifiant de l'appareil** | Notifications |

Non collectés : localisation précise, contacts du téléphone, santé, navigation, recherches, données de diagnostic, publicité.

## 6. Classification par âge

Répondez **Non / Aucun** partout (violence, peur, sexualité, jeux d'argent, alcool, etc.), sauf :

- **Contenu généré par les utilisateurs** ou **messagerie entre utilisateurs** : **Oui** (marketplace et discussions). Indiquez que l'app permet de **signaler** et de **bloquer**.
- **Accès web non restreint** : Non.
- **Conçue pour les enfants (Made for Kids)** : Non.

Apple calcule la note à partir de ces réponses. Acceptez celle qu'il propose.

## 7. Prix et disponibilité

- Prix : **Gratuit** (0 F).
- Disponibilité : **Sénégal** (ajouter d'autres pays plus tard si besoin).
- Distribution : App Store public.

## 8. Chiffrement (Export Compliance)

Déjà réglé dans l'application (`ITSAppUsesNonExemptEncryption: false`) : Apple ne pose plus la question à chaque version.
