"""Fusionne un lot de traductions wolof (clés « a.b.c ») dans src/i18n/wo.json.

    python3 scripts/wolof/merge.py scripts/wolof/lot1.tsv

Format du lot : une ligne par texte, « clé<TAB>traduction ». Vérifie que les variables
{{…}} sont les mêmes qu'en français.
"""

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
fr = json.loads((ROOT / "src/i18n/fr.json").read_text(encoding="utf-8"))
wo_path = ROOT / "src/i18n/wo.json"
wo = json.loads(wo_path.read_text(encoding="utf-8"))
VAR = re.compile(r"\{\{\s*(\w+)\s*\}\}")


def get(tree: dict, key: str) -> object:
    for part in key.split("."):
        tree = tree[part]
    return tree


errors = []
count = 0
for line in Path(sys.argv[1]).read_text(encoding="utf-8").splitlines():
    if not line.strip() or line.startswith("#"):
        continue
    key, text = line.split("\t", 1)
    french = get(fr, key)
    if sorted(VAR.findall(str(french))) != sorted(VAR.findall(text)):
        errors.append(f"{key} : variables différentes ({french!r} / {text!r})")
        continue
    node = wo
    *parents, last = key.split(".")
    for part in parents:
        node = node[part]
    node[last] = text
    count += 1

if errors:
    print("\n".join(errors))
    sys.exit(1)
wo_path.write_text(json.dumps(wo, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(f"{count} textes fusionnés")
