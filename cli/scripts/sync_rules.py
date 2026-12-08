"""Copy shared/rules.json into the CLI package, so an installed CLI has the same rules.

Usage:
    python cli/scripts/sync_rules.py          # copy
    python cli/scripts/sync_rules.py --check  # exit 1 if the copy differs (used by CI)
"""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "shared" / "rules.json"
COPY = ROOT / "cli" / "metascrub_cli" / "data" / "rules.json"


def main(argv: list[str]) -> int:
    source = SOURCE.read_bytes()
    if "--check" in argv:
        if not COPY.exists() or COPY.read_bytes() != source:
            print(f"{COPY} differs from {SOURCE}. Run: python cli/scripts/sync_rules.py")
            return 1
        print("Packaged rules match shared/rules.json")
        return 0
    COPY.parent.mkdir(parents=True, exist_ok=True)
    COPY.write_bytes(source)
    print(f"Copied {SOURCE.relative_to(ROOT)} -> {COPY.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
