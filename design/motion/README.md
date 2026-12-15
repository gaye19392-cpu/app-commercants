# Motion design de Mon Commerce

Une seule source pour le mouvement : **`design/tokens.json`** (couleurs, durées, courbes). Tout le reste en est généré :

```
design/tokens.json ──► npm run tokens  ──► mobile/src/theme/tokens.ts            (l'application)
                   └─► npm run motion  ──► design/motion/after-effects/scripts/MonCommerce_Projet.jsx
                                        ├─► design/motion/brand/MonCommerce.ase    (nuancier Adobe)
                                        ├─► design/motion/brand/motion-tokens.json (durées, courbes)
                                        └─► mobile/assets/animations/*.json        (Lottie de l'application)
```

## Les règles de mouvement

| Durée | ms | Usage |
|---|---|---|
| `instant` | 100 | Retour au toucher |
| `fast` | 150 | Case cochée, pastille |
| `base` | 250 | Apparition d'un élément, feuille |
| `slow` | 400 | Changement d'écran, grande carte |
| `celebrate` | 1200 | Succès, badge gagné |

| Courbe | cubic-bezier | Dans After Effects (influence sortie / entrée) |
|---|---|---|
| `standard` | 0.2, 0, 0, 1 | 20 % / 100 % |
| `enter` | 0, 0, 0, 1 | 1 % / 100 % |
| `exit` | 0.3, 0, 1, 1 | 30 % / 1 % |
| `emphasized` | 0.34, 1.56, 0.64, 1 | rebond léger : réservé aux succès |

Trois principes : le mouvement **explique** (d'où vient un élément, ce qui a réussi), il reste **court** (jamais plus de 400 ms pour l'interface), et il **s'efface** si le téléphone demande de réduire les animations (`Réglages › Accessibilité`) : l'application montre alors directement l'image finale.

## Les dossiers

```
design/motion/
├── brand/                 nuancier .ase et motion-tokens.json (générés)
└── after-effects/
    ├── scripts/           MonCommerce_Projet.jsx (généré) : crée le projet de marque
    ├── templates/         vos modèles .aet / .mogrt
    ├── projects/          vos projets .aep
    ├── footage/           rushes, images, sons (pas dans git)
    └── renders/           exports vidéo (pas dans git)
mobile/assets/animations/  success.json, badge.json : les Lottie utilisées par l'application
video-agent/               le studio vidéo des skills (voir video-agent/README.md)
.claude/skills/            les skills de Melvynx (vidéo, motion design, « better » pour l'interface)
```

## Installer les logiciels sur votre PC Windows

Ouvrez **PowerShell** et tapez ces commandes une par une :

```bash
winget install OpenJS.NodeJS.LTS
```

```bash
winget install Gyan.FFmpeg
```

```bash
winget install yt-dlp.yt-dlp
```

```bash
winget install DenoLand.Deno
```

```bash
winget install Git.Git
```

Fermez puis rouvrez PowerShell, puis vérifiez : `node --version`, `ffmpeg -version` et `yt-dlp --version` doivent répondre.

**La police Inter** (celle de l'application) : téléchargez-la sur https://rsms.me/inter/, ouvrez le dossier, sélectionnez les fichiers `.ttf`, clic droit, **Installer pour tous les utilisateurs**.

**LottieFiles Creator** (gratuit, dans le navigateur) remplace After Effects pour les animations de l'application. Adobe ne vend pas directement ses abonnements au Sénégal (« Vous ne pouvez pas effectuer cet achat dans votre pays ») : seule la voie des revendeurs agréés est possible.

**After Effects** (facultatif) est un logiciel payant d'Adobe (abonnement Creative Cloud, essai gratuit de 7 jours, achat via un revendeur au Sénégal) :
1. Installez **Creative Cloud** depuis https://www.adobe.com/fr/creativecloud.html, puis **After Effects** depuis Creative Cloud.
2. Installez **Bodymovin** (export Lottie) : dans Creative Cloud, onglet **Stock et Marketplace**, puis **Plug-ins**, cherchez « Bodymovin » et installez-le. Ou bien le plug-in **LottieFiles for After Effects**, qui fait la même chose.
3. Dans After Effects : **Modifier › Préférences › Scripts et expressions**, cochez **Autoriser les scripts à écrire des fichiers et à accéder au réseau** (Bodymovin en a besoin).

## Créer le projet After Effects de la marque

1. Ouvrez After Effects, puis **Fichier › Scripts › Exécuter le fichier de script…** et choisissez `design/motion/after-effects/scripts/MonCommerce_Projet.jsx`.
2. Le script crée :
   - **01_Compositions** : `MC_Logo_Reveal` (9:16, 3 s, le logo qui apparaît), `MC_Short_Template` (9:16, 20 s : accroche, 3 points, appel à télécharger, avec un calque guide des zones sûres d'Instagram et TikTok), `MC_Story_Carre` (1:1, la carte « Ce que j'ai gagné aujourd'hui ») ;
   - **02_Lottie** : `MC_Succes` et `MC_Badge` (512×512, 60 images/s, calques de forme seulement : exportables en Lottie) ;
   - **03_Couleurs** : un solide par couleur de la marque ; plus les dossiers `04_Rushes` et `05_Sons`.
3. Enregistrez le projet dans `design/motion/after-effects/projects/MonCommerce.aep`.
4. Pour les couleurs dans Illustrator ou Photoshop : **Nuanciers › Ouvrir la bibliothèque de nuances › Autre bibliothèque** → `design/motion/brand/MonCommerce.ase`.

## L'animation du logo

Le carré vert arrive avec un léger rebond, le « M » se dessine puis se remplit, le trait orange s'étire, puis « Mon Commerce » et « Ventes · Dettes · Stock » apparaissent lettre par lettre (4 s, 30 images/s).

**Dans After Effects** : **Fichier › Scripts › Exécuter le fichier de script…** → `design/motion/after-effects/scripts/MonCommerce_Logo_Animation.jsx`. Le script crée le dossier **06_Logo_Animation** avec trois compositions :

| Composition | Taille | Pour |
|---|---|---|
| `MC_Logo_Anim_16x9` | 1920×1080 | YouTube, présentations |
| `MC_Logo_Anim_9x16` | 1080×1920 | Reels, TikTok, Shorts, statut WhatsApp |
| `MC_Logo_Anim_1x1` | 1080×1080 | publications Instagram et Facebook |

Le logo est en calques de forme, à la géométrie de l'icône : il ne dépend d'aucune police. Tout le logo est rattaché au calque nul `Logo_Controle` : déplacez ou agrandissez ce seul calque. Pour changer le texte, double-cliquez sur le calque `Nom` ou `Slogan`. Pour exporter : **Composition › Ajouter à la file d'attente de rendu**, format **H.264**.

**Sans After Effects** : le même mouvement, rendu en MP4 avec Chromium et ffmpeg :

```bash
node design/motion/logo-animation/render.js
```

Les vidéos arrivent dans `design/motion/after-effects/renders/MC_Logo_Anim_{16x9,9x16,1x1}.mp4`. Les temps et les couleurs sont les mêmes dans les deux fichiers : si vous en changez un, changez l'autre.

## Créer une animation avec LottieFiles Creator (recommandé)

1. Sur https://lottiefiles.com, **Create › Lottie Creator › New file**. Scène **512 × 512**, **60 images/s**, **1,2 s**.
2. Couleurs de la marque : vert `#1B7F4C`, blanc `#FFFFFF` (les autres sont dans `brand/motion-tokens.json`).
3. Dessinez et animez à la main, ou demandez-le au **Copilot** (onglet à droite). Exemple de demande pour le succès : un disque vert qui grossit de 0 à 100 % avec un léger rebond (images 0 à 24), puis une coche blanche qui se dessine par *trim path* (images 20 à 50).
4. **Export › Lottie JSON**, nommé `success.json` ou `badge.json`, dans `mobile/assets/animations/`.
5. Le code n'a pas à changer. Évitez les fonctions marquées d'une couronne (payantes).

## Remplacer une animation de l'application par une version After Effects

1. Animez `MC_Succes` (ou `MC_Badge`) dans After Effects. Restez en **calques de forme**, et n'utilisez ni effets, ni flous, ni expressions : ils ne passent pas en Lottie.
2. **Fenêtre › Extensions › Bodymovin**, cochez la composition, choisissez le dossier de destination `mobile/assets/animations/` et le nom `success.json` (ou `badge.json`), puis **Render**.
3. Dans les réglages de Bodymovin : **Standard**, *Glyphs* décoché, *Include in json* coché pour les images (évitez les images si possible).
4. Le code n'a pas à changer : l'application lit le fichier du même nom. Gardez une taille de 512×512 et une durée d'environ 1,2 s.

Une animation faite à la main (LottieFiles Creator ou Bodymovin) n'est jamais écrasée par `npm run motion` ou `npm run lottie` : seuls les fichiers générés par le script (marqués `"meta": {"g": "mon-commerce/build-lottie"}`) sont régénérés. Pour revenir à la version générée : `npm run lottie -- --force`.

## Les skills vidéo de Melvynx (motion design des vidéos courtes)

Installés dans `.claude/skills/` :
- `short-editing` : montage « motion design » de vos vidéos (1080×1920 ou 16:9), avec tableaux animés, sous-titres mot à mot, musique et appel à l'action ;
- `vox` : une photo animée en collage papier façon documentaire Vox ;
- `studio-setup`, `studio-script`, `editing`, `broll`, `clips`, `steal`, `publish`, `short-translate`, `codex-images`, `insta-audit`, `outliers` ;
- `better` : améliore un écran de l'application (accessibilité, mise en page, couleurs, animations).

Sur votre PC, avec Claude Code ouvert dans le dossier `app-commercants` :
1. `/studio-setup` : vérifie les logiciels, installe le moteur de rendu (Chromium, whisper.cpp et son modèle de 0,5 Go, musiques : 3 à 6 minutes, une seule fois), puis vous pose 7 questions sur votre style. Donnez-lui le vert `#1B7F4C` et la police Inter pour rester dans la marque.
2. Déposez une prise dans `video-agent/takes/`, puis `/short-editing`.

Treg, ElevenLabs et Codex sont **facultatifs**, et payants pour Treg et ElevenLabs : les skills le disent toujours avant de dépenser.
