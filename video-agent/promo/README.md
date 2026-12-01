# Vidéo promo Mon Commerce (1080x1920, 36 s)

1. Voix off : `node video-agent/voix-elevenlabs.mjs --voice <id>` (texte : `video-agent/scripts/promo-mon-commerce.md`).
2. Étapes de l'application (version web en mode démonstration servie sur le port 8099) : `node video-agent/promo/capture-app.cjs <dossier> fr`, puis `… <dossier> wo`. Elles donnent chaque écran (montant tapé chiffre par chiffre, moyens de paiement, vente enregistrée, fiche client, marketplace en version haute pour le défilement) et la position des boutons touchés par le doigt (`boxes.json`).
3. Musique : `node .claude/skills/short-editing/engine/music.mjs bali --out <dossier>` (générée par le code, libre de droits).
4. Rendu : `node video-agent/promo/render.mjs <dossier des étapes> <musique.mp3>` (`--preview 5.9,19.8` pour quelques images seulement).

Sortie : `video-agent/edits/promo-mon-commerce/promo-mon-commerce.mp4` et `.srt`. Animation : `scene.js` (chaque image dépend seulement du temps) : caméra (`CAM` : zooms), doigt (`TAPS`), étapes de l'écran (`SEQ` : « tap », « push », « flip »). Mise en page : CSS de `render.mjs`.

## Version wolof (voix enregistrée)

ElevenLabs ne parle pas wolof : la voix est enregistrée au téléphone, avec une demi-seconde de pause entre les phrases.

1. Texte : `video-agent/scripts/promo-mon-commerce-wo.md`.
2. Calage (sans reconnaissance vocale : les pauses séparent les phrases, les mots sont répartis selon leur longueur) :
   `node video-agent/promo/align.mjs <enregistrement.m4a> video-agent/scripts/promo-mon-commerce-wo.md video-agent/takes/promo-mon-commerce-wo`
3. Étapes de l'application en wolof : `capture-app.cjs <dossier> wo` (fichiers `wo-…`).
4. `node video-agent/promo/render.mjs <captures> <musique.mp3> --lang wo` → `video-agent/edits/promo-mon-commerce-wo/promo-mon-commerce-wo.mp4`.

Textes à l'écran et repères de chaque langue : `langs.mjs`.
