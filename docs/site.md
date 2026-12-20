# Site de présentation

Le site est dans `site/` : une seule page (`index.html`), sans compilation, avec ses images dans `site/img/`.

Il est hébergé gratuitement sur Render (service **static site** `mon-commerce-site`) :

- Render publie le dossier `site/` de la branche `main`.
- Chaque `git push` qui touche `site/` met le site à jour tout seul, en 1 à 2 minutes.

## Relier votre nom de domaine

### 1. Acheter le nom

Exemples : `moncommerce.sn` ou `moncommerce.com`. Comptez environ 10 000 à 20 000 F par an.

- **En `.sn`** : passez par un bureau d'enregistrement agréé par le NIC Sénégal (liste sur nic.sn).
- **En `.com`** : Namecheap, OVH, Gandi, etc. La carte Visa, Wave ou Orange Money (carte virtuelle) marchent souvent.

Gardez bien l'accès au compte du bureau d'enregistrement : c'est là que vous réglerez les « DNS ».

### 2. Ajouter le domaine dans Render

1. Ouvrez dashboard.render.com, puis le service **mon-commerce-site**.
2. Allez dans **Settings › Custom Domains › Add Custom Domain**.
3. Ajoutez `moncommerce.sn` (votre nom), puis `www.moncommerce.sn`.

Render affiche alors les enregistrements DNS à créer.

### 3. Régler les DNS chez le bureau d'enregistrement

Créez exactement les valeurs affichées par Render. En général :

| Type | Nom | Valeur |
|---|---|---|
| `A` (ou `ALIAS` / `ANAME`) | `@` (le domaine nu) | l'adresse IP donnée par Render |
| `CNAME` | `www` | `mon-commerce-site.onrender.com` |

Supprimez les anciens enregistrements `A` ou `CNAME` pour `@` et `www`, comme la page « parking » du bureau d'enregistrement.

### 4. Vérifier

Dans Render, cliquez sur **Verify** à côté de chaque domaine. Le changement de DNS prend de quelques minutes à 24 heures. Le cadenas HTTPS est ajouté tout seul, et gratuitement, dès que le domaine est vérifié.

## Après le domaine

Dans `site/index.html`, remplacez `img/og.jpg` dans la balise `og:image` par l'adresse complète, par exemple `https://moncommerce.sn/img/og.jpg`. Ainsi, l'image apparaît quand le lien est partagé sur WhatsApp.

Mettez aussi l'adresse du site :

- dans la fiche Google Play (champ « Site web ») ;
- dans la demande d'expéditeur SMS chez Orange, si elle la demande.

## Le jour où l'application est sur Google Play

En bas de `site/index.html`, remplissez :

```js
var PLAY_URL = "https://play.google.com/store/apps/details?id=…";
```

Le bouton devient alors « Télécharger sur Google Play », et la phrase « arrive bientôt » disparaît.

## Modifier le site

Ouvrez `site/index.html` dans le navigateur pour voir le résultat, puis faites `git push`.

Pour changer une capture, remplacez le fichier `.webp` du même nom dans `site/img/` :

- format 585 × 1266 ;
- capture du téléphone en portrait.
