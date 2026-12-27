# Fiche Google Play : tout ce qu'il faut copier-coller

Langue par défaut de la fiche : **français (France) – fr-FR**. Les visuels sont dans ce dossier.

## 1. Fiche principale (Présence sur le Play Store › Fiche principale)

**Nom de l'application** (30 caractères au plus) :

```
Mon Commerce : ventes, dettes
```

**Description courte** (80 caractères au plus) :

```
Ventes, dettes, stock et bénéfice de votre boutique, même sans internet.
```

**Description complète** (4 000 caractères au plus) :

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
• Payez à la livraison, ou en ligne (Wave, Orange Money, carte).
• Bloquez ou signalez une personne à tout moment.

ET AUSSI
• Suivi de tontine, score de confiance, achats groupés entre commerçants.
• Formations audio courtes, badges et objectifs pour progresser.

PENSÉ POUR VOUS
• Fonctionne sans internet : tout se synchronise quand le réseau revient.
• Gros boutons, textes lus à voix haute, français et wolof.
• Votre code secret protège l'application.
• Vos données vous appartiennent : exportez-les ou supprimez votre compte à tout moment.

Essayez sans créer de compte : le mode démonstration montre une boutique d'exemple.
```

**Visuels** :

| Élément | Fichier | Exigence de Google |
|---|---|---|
| Icône de l'application | `icon-512.png` | 512 × 512, PNG, 1 Mo au plus |
| Image de présentation | `feature-graphic.png` | 1 024 × 500, PNG ou JPEG |
| Captures d'écran du téléphone | `screenshots/01-home.png` à `06-wolof.png` (1080 × 1920) | 2 à 8 images, 9:16 |

Pas de vidéo pour l'instant (champ facultatif). Les captures pour tablette sont facultatives.

## 2. Paramètres de la fiche (Présence sur le Play Store › Paramètres)

| Champ | Valeur |
|---|---|
| Type | Application |
| Catégorie | **Entreprise** (Business) |
| Tags | Comptabilité, Petites entreprises, Point de vente |
| Adresse e-mail | `moncommerce.support@gmail.com` (la même que `SUPPORT_EMAIL` dans Render) |
| Téléphone | facultatif : `+221751068842` (WhatsApp de support, déjà public sur la page de confidentialité) |
| Site web | `https://moncommerce.sn` (une fois le domaine relié, voir [docs/site.md](../../docs/site.md)) |

## 3. Contenu de l'application (Règles › Contenu de l'application)

### Règles de confidentialité

```
https://mon-commerce-api.onrender.com/confidentialite
```

### Accès à l'application

Choisir **« Tout ou partie des fonctionnalités sont limitées »**, puis ajouter une instruction :

- **Nom** : `Mode démonstration`
- **Instructions** :

```
Sur l'écran de connexion, touchez « Essayer sans compte (démonstration) ». Toute l'application est utilisable avec une boutique d'exemple (ventes, dettes, stock, marketplace, discussions). Le code secret n'est pas demandé en démonstration.
Pour tester la connexion par SMS, utilisez le numéro et le code ci-dessous (réservés à la revue).
```

- **Nom d'utilisateur** : le numéro de revue (voir § 6), **Mot de passe** : son code à 6 chiffres.

### Annonces

**Non**, l'application ne contient pas d'annonces publicitaires.

### Classification du contenu (questionnaire IARC)

- Adresse e-mail : `moncommerce.support@gmail.com`.
- Catégorie : **Toutes les autres catégories d'applications** (utilitaire, productivité).
- Violence, peur, sexualité, langage grossier, substances, jeux d'argent : **Non** partout.
- **Les utilisateurs peuvent-ils interagir ou échanger du contenu ?** **Oui** (discussions et annonces de la marketplace).
- **Partage de la position avec d'autres utilisateurs ?** **Oui** (position approximative de la boutique dans l'annuaire, seulement si le commerçant le choisit).
- **Achats numériques ?** **Non** (les commandes de la marketplace sont des objets physiques ; l'abonnement premium ne se paie pas dans la version Google Play).

### Public cible et contenu

- Tranches d'âge : **18 ans et plus** uniquement.
- L'application n'attire pas particulièrement les enfants : **Non**.

### Application d'actualités

**Non**.

### Fonctionnalités financières

Cocher **« Mon application ne propose aucune de ces fonctionnalités financières »**. Mon Commerce est un carnet de comptes : il n'accorde pas de prêt, ne garde pas d'argent et n'est pas un portefeuille. Le paiement en ligne des commandes de la marketplace passe par PayTech, comme sur un site marchand.

### Santé, applications gouvernementales, VPN

**Non** pour chacune.

### Sécurité des données

| Question | Réponse |
|---|---|
| Collecte ou partage de données personnelles | **Oui** |
| Données chiffrées en transit | **Oui** |
| Possibilité de demander la suppression | **Oui**, URL : `https://mon-commerce-api.onrender.com/suppression-compte` |
| Données partagées avec des tiers | **Non** (Supabase, Render, Orange SMS, Expo et PayTech traitent les données pour notre compte : ce sont des prestataires, pas un « partage » au sens de Google) |

Données **collectées** (toutes : **non partagées**, **traitées de façon éphémère : non**, **obligatoires** sauf mention) :

| Type de données (Google) | Pourquoi | Facultatif ? |
|---|---|---|
| Informations personnelles › **Nom** | Fonctionnement de l'application, gestion du compte | obligatoire |
| Informations personnelles › **Adresse e-mail** | Gestion du compte (connexion Google ou Apple) | facultatif |
| Informations personnelles › **Numéro de téléphone** | Gestion du compte (connexion par SMS), commandes | facultatif |
| Informations personnelles › **Autres infos** (noms et numéros des clients saisis) | Fonctionnement (carnet de dettes, rappels) | facultatif |
| Informations financières › **Historique des achats** | Commandes de la marketplace, abonnement | facultatif |
| Informations financières › **Autres infos financières** | Ventes, dépenses, dettes de la boutique | obligatoire |
| Position › **Position approximative** | Annuaire des boutiques, boutique en ligne | facultatif |
| Messages › **Autres messages dans l'application** | Discussions de la marketplace | facultatif |
| Photos et vidéos › **Photos** | Photos des annonces de la marketplace | facultatif |
| Activité dans les applications › **Autres contenus générés par l'utilisateur** | Annonces de la marketplace | facultatif |
| Identifiants d'appareil ou autres | Synchronisation, notifications | obligatoire |

Non collectés : position précise, contacts du téléphone, fichiers, audio, santé, navigation web, journaux de plantage, identifiants publicitaires.

## 4. Pays et prix

- Prix : **Gratuit**.
- Pays : **Sénégal** (ajouter d'autres pays plus tard si besoin).

## 5. Notes de version (première version)

```
Première version de Mon Commerce : ventes, dépenses, dettes, stock, reçus, boutique en ligne et marketplace. Fonctionne sans internet, en français et en wolof.
```

## 6. Numéro réservé à la revue

Google teste l'application avant de la publier. Gardez **un seul** numéro de test dans Supabase, réservé aux testeurs de Google, avec un code **difficile à deviner** :

1. Supabase › Authentication › Sign In / Providers › Phone › **Test Phone Numbers and OTPs**.
2. Remplacez `221771234567=123456` par un numéro inutilisé et un code au hasard, par exemple `2217XXXXXXXX=` suivi de 6 chiffres tirés au sort.
3. Donnez ce numéro et ce code **uniquement** dans le formulaire « Accès à l'application » ci-dessus.
4. Après la publication, vous pourrez le supprimer.
