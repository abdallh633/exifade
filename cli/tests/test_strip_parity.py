"""The CLI's cleaned files must be byte-identical to the website's.

fixtures/stripped/ is written by the website's own stripper (`npm run export-stripped`).
"""

from __future__ import annotations

import pytest
from conftest import IMAGES_DIR, STRIPPED_DIR

from metascrub_cli.strip import strip_metadata

STRIPPED = sorted(p.name for p in STRIPPED_DIR.iterdir())


def test_there_is_something_to_compare() -> None:
    assert len(STRIPPED) >= 17 and "truncated.jpg" in STRIPPED


@pytest.mark.parametrize("name", STRIPPED)
def test_strip_output_is_byte_identical_to_the_website(name: str) -> None:
    result = strip_metadata((IMAGES_DIR / name).read_bytes())
    assert result.ok, result.message
    assert result.data == (STRIPPED_DIR / name).read_bytes()
