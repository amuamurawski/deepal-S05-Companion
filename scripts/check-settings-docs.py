"""Report stored setting keys that the user documentation never names.

docs/SETTINGS.md ends with an appendix table that lists every key in
custom_components/deepal_companion/setting_keys.json. This check fails when a key
is missing from the documentation, so a new setting cannot ship undocumented.

Run from the repository root: python scripts/check-settings-docs.py
Exit 0 = documented, 1 = missing keys.
"""
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
KEYS = ROOT / "custom_components/deepal_companion/setting_keys.json"
DOCS = [ROOT / "docs/SETTINGS.md", ROOT / "docs/USAGE.md"]


def main() -> int:
    keys = json.loads(KEYS.read_text(encoding="utf-8"))
    text = "\n".join(path.read_text(encoding="utf-8") for path in DOCS if path.exists())
    missing = [
        key
        for key in keys
        if not re.search(r"(?<![\w-])" + re.escape(key) + r"(?![\w-])", text)
    ]
    print(f"settings keys: {len(keys)} | documented: {len(keys) - len(missing)} | missing: {len(missing)}")
    for key in missing:
        print(f"  MISSING {key}")
    return 1 if missing else 0


if __name__ == "__main__":
    sys.exit(main())
