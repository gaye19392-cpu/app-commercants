# Notifications push

Le téléphone est prévenu quand :

| Événement | Qui reçoit | Ouvre |
|---|---|---|
| Nouveau message dans une discussion du marketplace | l'autre personne | la discussion |
| Nouvelle commande (à la livraison, ou payée en ligne) | le vendeur | Mes commandes |
| Commande confirmée, livrée ou annulée | l'autre personne | Mes commandes |
| Paiement en ligne reçu | l'acheteur | Mes commandes |
| Premium activé après paiement | le commerçant | Mon abonnement |

L'autorisation est demandée **au bon moment** : après la première annonce publiée, le premier message envoyé ou la première commande. Elle n'est jamais demandée au premier lancement. On peut aussi l'activer dans **Plus › Notifications**.

## Comment ça marche

- Le téléphone obtient un jeton auprès d'Expo et l'envoie au serveur (`PUT /me/devices`, champ `push_token`).
- Le serveur envoie par le service push d'Expo (`exp.host`), qui relaie vers Google (Android) et Apple (iPhone). Aucune clé à ajouter dans Render.
- Une notification ne part que si l'action a réussi (transaction validée). L'envoi se fait en arrière-plan : il ne ralentit jamais l'application, et un échec d'envoi ne bloque rien.
- Un jeton refusé par Expo (application désinstallée) est effacé automatiquement.

## Ce qu'il faut pour les vraies versions

| Où | Ce qui marche |
|---|---|
| **iPhone avec Expo Go** | Devrait fonctionner pour les essais (Expo Go sur iPhone accepte les notifications push). |
| **Android avec Expo Go** | ❌ Expo Go ne reçoit plus les notifications push sur Android : il faut une vraie version (APK). |
| **APK / Google Play** | Il faut relier Firebase (gratuit) : voir ci-dessous. |
| **App Store** | Compte Apple Developer : EAS crée la clé de notifications Apple automatiquement pendant la construction. |

### Android : relier Firebase (une seule fois)

1. Sur [console.firebase.google.com](https://console.firebase.google.com), créez un projet « Mon Commerce » (gratuit).
2. Ajoutez une application **Android** avec le nom de package `sn.moncommerce.app`, puis téléchargez le fichier **google-services.json**.
3. Envoyez ce fichier à EAS (il est ignoré par git, donc EAS ne le prendrait pas tout seul). Depuis `mobile/`, avec le fichier téléchargé dans ce dossier :
   `npx eas-cli@latest env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --environment production --environment preview --visibility sensitive`
   `app.config.ts` le lit automatiquement (variable `GOOGLE_SERVICES_JSON`, ou fichier local `mobile/google-services.json` pour une construction sur le PC).
4. Dans Firebase : **Paramètres du projet** → **Comptes de service** → **Générer une nouvelle clé privée** (fichier JSON).
5. Envoyez cette clé à EAS, sans la mettre dans le dépôt : `npx eas-cli@latest credentials`, puis Android, puis **Google Service Account**, puis **Manage your Google Service Account Key for Push Notifications (FCM V1)**.
6. Reconstruisez l'APK.
