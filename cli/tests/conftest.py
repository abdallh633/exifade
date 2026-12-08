"""Shared paths and helpers for the CLI tests."""

from __future__ import annotations

import json
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
FIXTURES_DIR = REPO_ROOT / "fixtures"
IMAGES_DIR = FIXTURES_DIR / "images"
STRIPPED_DIR = FIXTURES_DIR / "stripped"
EXPECTED: dict[str, dict] = json.loads((FIXTURES_DIR / "expected.json").read_text(encoding="utf-8"))


def fixture_bytes(name: str) -> bytes:
    return (IMAGES_DIR / name).read_bytes()
