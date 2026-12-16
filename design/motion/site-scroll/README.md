# Démo : site en motion design piloté par le défilement

Une page vitrine où la caméra entre dans un commerce au fil du défilement, avec de grands titres qui apparaissent et s'effacent, et un écran de chargement avec un compteur de 000 à 100. C'est la technique des pages produits d'Apple : une vidéo découpée en images, et la molette choisit l'image affichée.

Le commerce (« Kër Barber »), les tarifs, l'adresse et le numéro sont **fictifs**. Les images sont **provisoires** : une scène 3D simple dessinée en code, à remplacer par une vraie vidéo.

## Voir la démo

La page charge ses images avec des requêtes : il faut un petit serveur, pas un double-clic sur le fichier.

```bash
cd design/motion/site-scroll
```

```bash
python3 -m http.server 8000
```

Puis ouvrir http://localhost:8000.

## Ce qu'il y a dans le dossier

| Fichier | Rôle |
|---|---|
| `index.html` | La page : écran de chargement, scène pilotée au défilement, tarifs, infos |
| `frames/` | 144 images paysage (ordinateur), `0001.webp` à `0144.webp` |
| `frames-mobile/` | 144 images verticales (téléphone), mêmes noms |
| `vendor/` | GSAP 3.15.1 + ScrollTrigger (animations liées au défilement), Lenis 1.3.29 (défilement fluide) |
| `outils/scene.html` | La scène provisoire dessinée en code (s'ouvre aussi seule dans un navigateur) |
| `outils/generer-images.mjs` | Regénère les images provisoires avec Playwright |

## Mettre votre vraie vidéo

1. **Tournez ou générez la vidéo.** Un seul plan continu, lent et stable, de la rue jusqu'à l'intérieur, 5 à 10 secondes. Avec une IA vidéo (Kling, Veo, Runway, Higgsfield…), partez d'une photo de la façade et demandez un « slow dolly push-in through the door into the shop » (lent travelling avant qui passe la porte et entre dans la boutique). Faites une version 16:9 pour ordinateur et, si possible, une version 9:16 pour téléphone.

2. **Découpez-la en images** (remplace les images provisoires) :

```bash
rm -f frames/*.webp && ffmpeg -i video-16x9.mp4 -vf "fps=24,scale=1440:-2" -c:v libwebp -quality 78 frames/%04d.webp
```

```bash
rm -f frames-mobile/*.webp && ffmpeg -i video-9x16.mp4 -vf "fps=24,scale=720:-2" -c:v libwebp -quality 78 frames-mobile/%04d.webp
```

Sans version verticale, découpez la vidéo 16:9 dans les deux dossiers : la page la recadrera au centre sur téléphone.

3. **Indiquez le nombre d'images** dans `index.html` : `const COUNT = 144;`. Les deux dossiers doivent avoir le même nombre d'images.

```bash
ls frames | wc -l
```

## Régler l'animation

Tout se règle dans le script en bas de `index.html` :

- **Longueur du défilement** : `#scene{height:620vh}` dans le CSS. Plus c'est haut, plus la caméra avance lentement.
- **Moment où chaque titre apparaît et disparaît** : les lignes `inn('#t1', 3.2); out('#t1', 4.6);`. Le trajet complet va de 0 à 10.
- **Fluidité** : `lerp: .085` dans `new Lenis(...)` (plus petit = plus d'inertie) et `scrub: .6` dans le ScrollTrigger (temps de rattrapage de l'image).
- **Textes, tarifs, infos** : directement dans le HTML et dans les tableaux `prices` et `infos` du script.

## Bonnes pratiques

- Restez sous 3 à 5 Mo d'images au total : 120 à 200 images WebP, 1440 px de large au maximum sur ordinateur et 720 px sur téléphone.
- Le compteur de chargement compte les vraies images chargées : il reflète l'attente réelle.
- Si la personne a demandé à réduire les animations (réglage du système), Lenis et les flous sont coupés ; la séquence suit toujours le défilement, puisque c'est elle qui la commande.
