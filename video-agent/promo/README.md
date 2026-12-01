# Vidéo promo Mon Commerce (1080x1920, 36 s)

1. Voix off : `node video-agent/voix-elevenlabs.mjs --voice <id>` (texte : `video-agent/scripts/promo-mon-commerce.md`).
2. Captures brutes de l'application (version web en mode démonstration, 1080x1920) : `01-accueil.png`, `02-vente.png`, `03-dettes.png`, `04-stock.png`, `07-marketplace.png`, `10-wolof.png`.
3. Musique : `node .claude/skills/short-editing/engine/music.mjs bali --out <dossier>` (générée par le code, libre de droits).
4. Rendu : `node video-agent/promo/render.mjs <captures> <musique.mp3>` (`--preview 5.9,19.8` pour quelques images seulement).

Sortie : `video-agent/edits/promo-mon-commerce/promo-mon-commerce.mp4` et `.srt`. Animation : `scene.js` (chaque image dépend seulement du temps), mise en page : CSS de `render.mjs`.

## Version wolof (voix enregistrée)

ElevenLabs ne parle pas wolof : la voix est enregistrée au téléphone, avec une demi-seconde de pause entre les phrases.

1. Texte : `video-agent/scripts/promo-mon-commerce-wo.md`.
2. Calage (sans reconnaissance vocale : les pauses séparent les phrases, les mots sont répartis selon leur longueur) :
   `node video-agent/promo/align.mjs <enregistrement.m4a> video-agent/scripts/promo-mon-commerce-wo.md video-agent/takes/promo-mon-commerce-wo`
3. Captures de l'application en wolof : `wo-01-accueil.png`, `wo-02-vente.png`, `wo-03-dettes.png`, `wo-04-stock.png`, `wo-07-marketplace.png`.
4. `node video-agent/promo/render.mjs <captures> <musique.mp3> --lang wo` → `video-agent/edits/promo-mon-commerce-wo/promo-mon-commerce-wo.mp4`.

Textes à l'écran et repères de chaque langue : `langs.mjs`.
