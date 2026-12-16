# Sites en motion design, à votre style

Une page vitrine où la caméra entre dans votre commerce au fil du défilement. Par-dessus, de grands titres apparaissent puis s'effacent, et un écran de chargement compte de 000 à 100. C'est la technique des pages produits d'Apple : une vidéo découpée en images, et la molette choisit l'image affichée.

**Vous fournissez** vos vidéos, vos consignes et vos prompts d'IA vidéo. **Le moteur fait le reste.** Chaque style est un dossier à vous.

## Le plus simple : demander à Claude

Dans Claude Code, sur ce projet :

```
/site-motion ma-boutique video/entree.mp4 Ambiance chaleureuse, couleurs terre et vert, je tutoie
```

Claude crée ou reprend votre style, lit vos consignes, place les titres aux bons moments de votre vidéo, construit le site, le vérifie sur ordinateur et sur téléphone, puis vous donne le lien. Les instructions qu'il suit sont dans `.claude/skills/site-motion/SKILL.md`.

Sans vidéo, demandez-lui votre prompt d'IA vidéo : il le rédige à partir de votre modèle.

## Comment c'est rangé

```
design/motion/site-scroll/
├── styles/
│   ├── exemple/              un style complet à copier (Kër Barber, commerce fictif)
│   │   ├── MON-STYLE.md      vos consignes, avec vos mots, et vos prompts d'IA vidéo
│   │   ├── style.json        les réglages : couleurs, polices, titres, sections, vidéo
│   │   └── video/            vos vidéos sources (ordinateur.mp4, telephone.mp4)
│   └── <votre-style>/        même chose pour chacun de vos styles
├── modele/                   le moteur commun (index.html + bibliothèques GSAP et Lenis)
├── outils/
│   ├── construire.mjs        style + vidéos  →  site prêt à mettre en ligne
│   ├── scene.html            la scène 3D provisoire de l'exemple
│   └── generer-images.mjs    refait les vidéos provisoires de l'exemple
└── sites/<votre-style>/      le site construit (pas enregistré dans git, on le reconstruit)
```

## Le faire vous-même

1. **Créez votre style** en copiant l'exemple :

```bash
cp -r design/motion/site-scroll/styles/exemple design/motion/site-scroll/styles/ma-boutique
```

2. **Écrivez vos consignes** dans `MON-STYLE.md` : votre commerce, votre ambiance, vos couleurs, votre ton, ce que vous voulez et ce que vous ne voulez jamais, vos prompts d'IA vidéo.

3. **Mettez vos vidéos** dans `video/` : une horizontale (16:9) pour l'ordinateur et, si possible, une verticale (9:16) pour le téléphone. Avec une seule vidéo horizontale, le téléphone est recadré au centre. Bon format : un seul plan continu, lent et stable, de 5 à 10 secondes.

4. **Réglez `style.json`** :

| Champ | Ce qu'il règle |
|---|---|
| `nom`, `description` | Le nom affiché en haut et dans l'onglet |
| `couleurs` | `fond`, `texte`, `surVideo` (titres posés sur la vidéo), `discret`, `accent` (boutons, logo), `lueur`, `ligne` |
| `polices` | Une police Google Fonts pour les titres et une pour le texte. `largeur: 125` étire les titres, seulement avec les polices qui le permettent (Archivo, Roboto Flex…) |
| `chargement` | `logo` : un fichier `.svg` ou `.png` de votre dossier ; sinon `lettre` |
| `entete` | Le bouton en haut à droite (laissez `bouton` vide pour l'enlever) |
| `video` | Les fichiers, `imagesParSeconde` (24 par défaut), la largeur et la `qualite` des images |
| `titres` | Le texte, le `sousTitre`, la `position` (`gauche`, `centre`, `droite`), et `debut` / `fin` en **pourcentage du trajet** (0 à 100). Un retour à la ligne s'écrit `\n` |
| `defilement` | `longueur` (620 : plus haut = caméra plus lente), `fluidite` (plus petit = plus d'inertie), `flou` des titres, `zoomDepart` |
| `sections` | Ce qui vient après la visite : `tarifs` (lignes nom, détail, prix), `infos` (blocs titre, texte), ou `texte` |
| `piedDePage` | Les lignes du bas de page |

5. **Construisez** (il faut Node et ffmpeg) :

```bash
node design/motion/site-scroll/outils/construire.mjs ma-boutique
```

6. **Regardez** :

```bash
cd design/motion/site-scroll/sites/ma-boutique && python3 -m http.server 8000
```

Puis ouvrez http://localhost:8000. Pour mettre le site en ligne, envoyez le dossier `sites/ma-boutique/` sur n'importe quel hébergement de site statique (Render, Netlify, Cloudflare Pages…).

## Bonnes pratiques

- Restez sous 300 images et sous 5 Mo par série : le constructeur prévient si vous dépassez.
- Une vidéo de plus de 50 Mo ne va pas dans git : gardez-la ailleurs et ne commitez que le reste du style.
- Si le système demande de réduire les animations, le site coupe le défilement fluide et les flous ; la vidéo suit toujours le défilement.
