"""The CLI must give exactly the website's risk result for every fixture.

fixtures/expected_risk.json is written by the website's own engine
(`npm run export-risk`). Any difference is a bug in the Python code: fix the code, never
the expected file.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from metascrub_cli.reader import read_metadata
from metascrub_cli.risk import assess_risk
from metascrub_cli.rules import load_rules

REPO_ROOT = Path(__file__).resolve().parents[2]
FIXTURES = REPO_ROOT / "fixtures"
EXPECTED: dict[str, dict] = json.loads(
    (FIXTURES / "expected_risk.json").read_text(encoding="utf-8")
)
RULES = load_rules(REPO_ROOT / "shared" / "rules.json")
TECHNICAL_SOURCES = {s.lower() for s in RULES["technicalSources"]}


def test_every_fixture_has_an_expected_result() -> None:
    names = sorted(p.name for p in (FIXTURES / "images").iterdir() if not p.name.startswith("."))
    assert names == sorted(EXPECTED)


@pytest.mark.parametrize("name", sorted(EXPECTED))
def test_risk_matches_the_website(name: str) -> None:
    expected = EXPECTED[name]
    result = read_metadata((FIXTURES / "images" / name).read_bytes())
    report = assess_risk(result, RULES)

    assert report.assessable == expected["assessable"]
    assert report.score == expected["score"]
    assert report.level == expected["level"]
    assert [f.id for f in report.findings] == [f["id"] for f in expected["findings"]]
    assert [f.severity for f in report.findings] == [f["severity"] for f in expected["findings"]]
    assert [f.evidence for f in report.findings] == [f["evidence"] for f in expected["findings"]]
    assert report.counts == expected["counts"]
    keys = sorted(
        {f"{f.source}:{f.key}" for f in result.fields if f.source.lower() not in TECHNICAL_SOURCES}
    )
    assert keys == expected["fieldKeys"]


def test_packaged_rules_equal_the_shared_rules() -> None:
    packaged = REPO_ROOT / "cli" / "metascrub_cli" / "data" / "rules.json"
    assert packaged.read_bytes() == (REPO_ROOT / "shared" / "rules.json").read_bytes()
    assert load_rules() == RULES
