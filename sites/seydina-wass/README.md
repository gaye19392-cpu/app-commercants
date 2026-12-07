# Site de vente en ligne Seydina Wass

Site indépendant de la boutique Seydina Wass (boissons artisanales, Keur Massar – Terminus 61), avec son propre espace gérant.

- **Site public** (`/`) : accueil animé, une boisson à la fois, avec un fond de la couleur de la boisson. On y trouve aussi les affiches publicitaires, les boissons en bouteille avec panier, le menu au verre, « Notre histoire » avec le mot du fondateur, et le contact avec la carte.
- **Commande** : le client remplit nom, téléphone, livraison ou retrait. La commande est enregistrée dans la base, puis le client peut aussi l'envoyer sur WhatsApp.
- **Espace gérant** (`/admin/`), pensé pour le téléphone :
  - **Commandes** : chiffres du jour, suivi (nouvelle → confirmée → en livraison → livrée), appel et WhatsApp en un geste, alerte sonore à chaque nouvelle commande.
  - **Produits** : photo prise avec le téléphone, formats et prix, prix promo barré, prix au verre, stock, visibilité.
  - **Affiches** : publier une affiche depuis le téléphone, avec dates de début et de fin.
  - **Entreprise** : nom, logo, slogan, histoire, fondateur, contacts, réseaux sociaux, ouverture et fermeture des commandes, accès des gérants, mot de passe.

## Technique

- Vite, HTML, CSS et JavaScript, sans framework. Les animations utilisent les transitions CSS et la Web Animations API.
- Supabase (projet `seydina-wass`, région Paris) : base PostgreSQL, connexion des gérants par e-mail, stockage des photos (bucket `media`), notification en direct des nouvelles commandes.
- Sécurité :
  - Règles RLS sur toutes les tables. Les visiteurs lisent les produits, les affiches et les infos ; seuls les gérants écrivent.
  - Les commandes passent par la fonction `place_order`, qui recalcule les prix côté serveur. Elle limite aussi chaque numéro à 5 commandes par heure.
- Les clés dans `src/config.js` sont publiques (clé « publishable ») ; les droits sont protégés par les règles de la base.

## Lancer en local

```bash
npm install
```

```bash
npm run dev
```

## Mise en ligne (Render, site statique)

- Commande de build : `cd sites/seydina-wass && npm ci && npm run build`
- Dossier publié : `sites/seydina-wass/dist`

## Premier gérant

1. Dans Supabase, ajoutez l'adresse e-mail du gérant à la table `admin_emails`, en minuscules.
2. Le gérant ouvre `/admin/` et touche « Première connexion ? Créer mon compte ».
3. Il confirme son adresse avec le lien reçu par e-mail.
4. Il se connecte. Ensuite, il peut autoriser d'autres adresses depuis « Entreprise → Accès ».

Dans Supabase, sous **Authentication → URL Configuration**, mettez l'adresse du site dans **Site URL** et `https://<adresse-du-site>/admin/` dans **Redirect URLs**. Sans ce réglage, les liens de confirmation et de mot de passe oublié ne ramènent pas au site.
