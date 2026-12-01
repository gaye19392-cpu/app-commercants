# Vidéo promo Mon Commerce (1080x1920, 36 s)

1. Voix off : `node video-agent/voix-elevenlabs.mjs --voice <id>` (texte : `video-agent/scripts/promo-mon-commerce.md`).
2. Captures brutes de l'application (version web en mode démonstration, 1080x1920) : `01-accueil.png`, `02-vente.png`, `03-dettes.png`, `04-stock.png`, `07-marketplace.png`, `10-wolof.png`.
3. Musique : `node .claude/skills/short-editing/engine/music.mjs bali --out <dossier>` (générée par le code, libre de droits).
4. Rendu : `node video-agent/promo/render.mjs <captures> <musique.mp3>` (`--preview 5.9,19.8` pour quelques images seulement).

Sortie : `video-agent/edits/promo-mon-commerce/promo-mon-commerce.mp4` et `.srt`. Animation : `scene.js` (chaque image dépend seulement du temps), mise en page : CSS de `render.mjs`.
