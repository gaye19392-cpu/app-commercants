---
name: site-motion
description: Construit un site vitrine en motion design piloté par le défilement (la caméra entre dans le lieu image par image, grands titres qui apparaissent et s'effacent, écran de chargement avec compteur) à partir des vidéos et du style de l'utilisateur. Utiliser quand l'utilisateur dit /site-motion, « fais-moi le site avec ma vidéo », « crée mon style de site », « nouveau style », « change mon style », donne une vidéo pour un site vitrine, ou demande un prompt d'IA vidéo pour son site. Lit styles/<nom>/MON-STYLE.md (ses consignes, qui priment sur les choix par défaut), remplit style.json, découpe les vidéos avec ffmpeg, vérifie le rendu et le publie.
argument-hint: "[nom-du-style] [vidéo(s)] [consignes]"
---

# Site motion design à la façon de l'utilisateur

Tout vit dans `design/motion/site-scroll/` (noté `R` ci-dessous) :

- `R/styles/<nom>/MON-STYLE.md` : les consignes de l'utilisateur, avec ses mots, et ses prompts d'IA vidéo. **C'est sa voix : ne le réécrivez pas à votre goût.**
- `R/styles/<nom>/style.json` : les réglages que lit le moteur (couleurs, polices, titres et leurs moments, sections, vidéo, défilement).
- `R/styles/<nom>/video/` : ses vidéos sources (une 16:9 « ordinateur », une 9:16 « telephone », ou une seule).
- `R/modele/index.html` : le moteur commun. **Ne le modifiez pas pour un site** : tout passe par `style.json`. Ne le touchez que si l'utilisateur demande une nouvelle possibilité pour tous ses sites.
- `R/outils/construire.mjs <nom>` : découpe les vidéos et écrit le site dans `R/sites/<nom>/` (dossier ignoré par git).
- `R/styles/exemple/` : un style complet à copier, avec le format de chaque champ.

Parlez en français, simplement, comme à quelqu'un qui n'est pas développeur. Une ligne avant chaque étape longue.

## Ordre de priorité

1. Ce que l'utilisateur dit dans son message du moment.
2. `MON-STYLE.md` du style choisi : lisez-le **en entier** avant de toucher à quoi que ce soit, et appliquez chaque consigne (couleurs, police, ton, nombre de titres, rythme, interdits).
3. Les réglages de `styles/exemple/style.json`, seulement pour ce que ni 1 ni 2 ne disent.

Quand une consigne du message vaut pour toujours (« à partir de maintenant », « toujours », « jamais », ou une correction qu'il répète), ajoutez-la sous « Mes consignes en plus » de `MON-STYLE.md`, avec ses mots, et dites-le en une ligne.

## 1. Choisir ou créer le style

- `ls R/styles`. Un seul style en dehors de `exemple` : prenez-le. Plusieurs : prenez celui qu'il nomme, sinon demandez lequel.
- **Nouveau style** (il le demande, ou il n'a que `exemple`) : nom en minuscules avec tirets (`boutique-ndiaye`). Copiez `styles/exemple/style.json` et `styles/exemple/MON-STYLE.md` dans `styles/<nom>/`. Remplissez `MON-STYLE.md` avec ce qu'il vous a dit, sous les mêmes titres. Ce qu'il n'a pas dit, laissez le titre avec une ligne « (à compléter) » au lieu d'inventer. S'il manque l'essentiel pour commencer (le nom du commerce, l'ambiance), posez une seule question groupée.
- Ne modifiez jamais `styles/exemple/` pour son site : c'est la référence.

## 2. La vidéo

- **Il donne une ou deux vidéos** : copiez-les dans `styles/<nom>/video/` (noms simples : `ordinateur.mp4`, `telephone.mp4`) et mettez les chemins dans `style.json` › `video`. Une vidéo verticale seule va dans `"telephone"`, une horizontale seule dans `"ordinateur"` (le téléphone sera recadré au centre). Vérifiez avec `ffprobe -v error -show_entries format=duration:stream=width,height -of default=nw=1 <vidéo>`.
- Plus de 12 secondes : baissez `imagesParSeconde` (15 à 20) pour rester sous 300 images, ou proposez de couper la vidéo (`ffmpeg -ss <début> -t <durée>`).
- **Il n'a pas encore de vidéo** : écrivez-lui son prompt d'IA vidéo à partir de la section « Mes prompts vidéo IA » de `MON-STYLE.md`, en remplaçant les crochets par son commerce. Donnez les deux versions (16:9 et 9:16) dans des blocs de code, en rappelant de donner une photo de sa façade comme première image. Proposez de construire en attendant avec les vidéos provisoires de `styles/exemple/video/` (copiez-les dans son dossier, et dites clairement que ce sont des images provisoires).
- Ne publiez pas une vidéo qu'il n'a pas filmée ou générée lui-même, ni les vidéos d'un autre commerce.

## 3. Remplir style.json

- Format de chaque champ : celui de `styles/exemple/style.json`. Couleurs en `#rrggbb`. `surVideo` est la couleur des titres posés sur la vidéo : claire si la vidéo est sombre.
- Polices : des noms de Google Fonts. `largeur` (texte étiré) ne marche qu'avec les polices qui ont cet axe (Archivo, Roboto Flex, Anybody…) ; sinon, retirez-la.
- **Placer les titres au bon moment.** Faites une planche de la vidéo pour voir ce qui se passe à chaque instant : `ffmpeg -v error -i <vidéo> -vf "fps=<10 images sur toute la durée>,scale=320:-1,tile=5x2" -frames:v 1 <scratchpad>/planche.png`, puis regardez-la. `debut` et `fin` sont des pourcentages du trajet (0 à 100). Le premier titre a `debut: 0` (affiché à l'ouverture). Laissez au moins 8 points entre la fin d'un titre et l'arrivée du suivant. Accrochez chaque titre à un moment de la vidéo (passer la porte, un geste, un produit).
- Textes : son ton, tel que `MON-STYLE.md` le décrit. N'inventez ni chiffres, ni avis, ni récompenses, ni prix : ce qu'il n'a pas donné reste à compléter et vous le lui dites. Adresse et téléphone : seulement ceux qu'il donne.
- Le pied de page ne garde « images provisoires » que si les vidéos sont celles de l'exemple.

## 4. Construire et vérifier

```bash
node design/motion/site-scroll/outils/construire.mjs <nom>
```

Lisez les avertissements (trop d'images, trop lourd) et corrigez `style.json` si besoin. Puis regardez le résultat : servez `R/sites/<nom>/` avec un petit serveur local et prenez avec Playwright des captures en 1280×800 et 390×844, à 0 %, 40 %, 60 %, 90 % du trajet de `#scene` et sur les sections du bas. Attendez environ 4 s après le chargement, puis 2 s après chaque défilement. Vérifiez : aucun message d'erreur dans la console, titres lisibles sur la vidéo, rien de coupé sur téléphone, couleurs et police conformes à `MON-STYLE.md`. Corrigez et reconstruisez avant de montrer.

## 5. Livrer

- Publiez `R/sites/<nom>/` comme page (outil de publication à partir de fichiers, au plus 256 fichiers par envoi : d'abord `index.html`, `vendor/`, `frames/` et un éventuel `logo.*`, puis `frames-mobile/` dans un second envoi sur le même artefact). Pour une mise à jour, republiez sur l'artefact existant.
- Commitez `styles/<nom>/` (pas `sites/`). Une vidéo de plus de 50 Mo ne se commite pas : prévenez-le et laissez-la hors de git.
- Dites en quelques lignes ce que vous avez appliqué de son style, ce qui reste « à compléter », et donnez le lien.

## Changer un site existant

« Le titre arrive trop tôt », « plus lent », « mets du vert » : modifiez seulement `style.json` (`debut`/`fin`, `defilement.longueur`, `couleurs`…), reconstruisez, vérifiez, republiez. Plus lent = `longueur` plus grand (620 par défaut). Défilement plus « glissant » = `fluidite` plus petit (0,05 à 0,1).
