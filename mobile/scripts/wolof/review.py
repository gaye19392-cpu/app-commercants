"""Fichier de relecture du wolof, et application des corrections.

    python3 scripts/wolof/review.py export   → ../docs/traduction-wolof.csv
    python3 scripts/wolof/review.py apply    ← applique la colonne « correction »

Le relecteur remplit seulement la colonne « correction » (laisser vide si c'est bon).
Les variables {{…}} doivent rester identiques.
"""

import csv
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CSV = ROOT.parent / "docs" / "traduction-wolof.csv"
VAR = re.compile(r"\{\{\s*(\w+)\s*\}\}")


def flat(tree: dict, prefix: str = "") -> dict[str, str]:
    out: dict[str, str] = {}
    for k, v in tree.items():
        key = f"{prefix}.{k}" if prefix else k
        out.update(flat(v, key) if isinstance(v, dict) else {key: v})
    return out


fr = flat(json.loads((ROOT / "src/i18n/fr.json").read_text(encoding="utf-8")))
wo_path = ROOT / "src/i18n/wo.json"
wo_tree = json.loads(wo_path.read_text(encoding="utf-8"))
wo = flat(wo_tree)

if sys.argv[1:] == ["export"]:
    with CSV.open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f, delimiter=";")
        writer.writerow(["cle", "francais", "wolof_propose", "correction"])
        for key, text in fr.items():
            writer.writerow([key, text, wo.get(key, ""), ""])
    print(f"{len(fr)} lignes → {CSV}")
elif sys.argv[1:] == ["apply"]:
    errors, applied = [], 0
    with CSV.open(encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f, delimiter=";"):
            fix = (row.get("correction") or "").strip()
            if not fix:
                continue
            key = row["cle"]
            if sorted(VAR.findall(fr[key])) != sorted(VAR.findall(fix)):
                errors.append(f"{key} : garder les variables {VAR.findall(fr[key])}")
                continue
            node = wo_tree
            *parents, last = key.split(".")
            for part in parents:
                node = node[part]
            node[last] = fix
            applied += 1
    if errors:
        print("\n".join(errors))
        sys.exit(1)
    wo_path.write_text(json.dumps(wo_tree, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{applied} corrections appliquées")
else:
    print(__doc__)
