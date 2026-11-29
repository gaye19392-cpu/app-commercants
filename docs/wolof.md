# Traduction en wolof

Les **797 textes** de l'application ont une traduction wolof (`mobile/src/i18n/wo.json`), en wolof urbain courant, celui des commerçants de Dakar. Les mots français déjà usuels sont gardés : boutik, stock, kiliyaan, dépense, compte…

⚠️ **Ces traductions sont une première version, faite sans locuteur natif.** Avant la publication, faites-les relire par une personne qui parle wolof au quotidien, idéalement un commerçant.

## Ce que voit l'utilisateur

| Langue choisie | Affichage |
|---|---|
| Français | Tout en français |
| Wolof | Tout en wolof. Si un texte manquait, le français s'afficherait à sa place. |
| Les deux | Français en premier, wolof en dessous, sur les éléments principaux (comme sur les maquettes Figma) |

La lecture à voix haute reste en **français** : les voix des téléphones ne parlent pas wolof. Pour le wolof parlé, il faudra des enregistrements, que les formations audio sont déjà prêtes à recevoir.

## Faire relire

1. Envoyez au relecteur le fichier **`docs/traduction-wolof.csv`**. Il s'ouvre avec Excel, LibreOffice ou Google Sheets (séparateur `;`). Il contient 4 colonnes : `cle`, `francais`, `wolof_propose`, `correction`.
2. Le relecteur remplit **seulement la colonne `correction`**, uniquement quand la proposition ne convient pas. Il doit garder tels quels les mots entre doubles accolades, par exemple `{{count}}` ou `{{name}}` : l'application les remplace par un nombre ou un nom.
3. Remettez le fichier corrigé au même endroit, puis, dans `mobile/` :

```bash
python3 scripts/wolof/review.py apply
```

Le script refuse une correction qui aurait perdu ou modifié une variable `{{…}}`. Ce contrôle tourne aussi automatiquement à chaque envoi sur GitHub (`npm run i18n:check`).

4. Régénérez le fichier de relecture si des textes ont changé :

```bash
python3 scripts/wolof/review.py export
```

## Ajouter un texte plus tard

Ajoutez la clé dans `fr.json` **et** dans `wo.json`. La vérification automatique échoue si les deux fichiers n'ont pas les mêmes clés.
