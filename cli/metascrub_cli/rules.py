"""Load and check the shared privacy rules (shared/rules.json).

The installed package carries a copy in ``metascrub_cli/data/rules.json`` (kept equal to
the shared file by ``cli/scripts/sync_rules.py``; CI fails if they differ). ``--rules``
can point at another file.
"""

from __future__ import annotations

import json
from importlib import resources
from pathlib import Path
from typing import Any

SEVERITIES = ("low", "medium", "high", "critical")
MATCH_TYPES = ("anyField", "flag", "container")
FLAGS = ("gps", "thumbnail", "trailer")


class RulesError(ValueError):
    """The rules file is missing or does not have the expected shape."""


def _fail(message: str) -> None:
    raise RulesError(message)


def validate_rules(rules: Any) -> dict[str, Any]:
    """Check the parts of the format the engine relies on (see shared/rules.schema.json)."""
    if not isinstance(rules, dict):
        _fail("rules must be a JSON object")
    levels = rules.get("levels")
    if not isinstance(levels, list) or not levels:
        _fail('"levels" must be a non-empty list')
    for level in levels:
        if not isinstance(level, dict) or level.get("name") not in SEVERITIES:
            _fail(f"bad level: {level!r}")
        if not isinstance(level.get("min"), int):
            _fail(f"level {level.get('name')} needs an integer min")
    for key in ("technicalSources", "technicalKeys"):
        if not isinstance(rules.get(key, []), list):
            _fail(f'"{key}" must be a list')
    categories = rules.get("categories")
    if not isinstance(categories, dict) or "other" not in categories:
        _fail('"categories" must be an object with an "other" entry')
    seen: set[str] = set()
    for rule in rules.get("rules", []):
        if not isinstance(rule, dict):
            _fail("every rule must be an object")
        rid = rule.get("id")
        if not isinstance(rid, str) or rid in seen:
            _fail(f"rule ids must be unique strings: {rid!r}")
        seen.add(rid)
        if rule.get("severity") not in SEVERITIES:
            _fail(f"rule {rid}: bad severity {rule.get('severity')!r}")
        weight = rule.get("weight")
        if not isinstance(weight, int) or not 0 <= weight <= 100:
            _fail(f"rule {rid}: weight must be an integer 0-100")
        if rule.get("category") not in categories:
            _fail(f"rule {rid}: unknown category {rule.get('category')!r}")
        match = rule.get("match")
        if not isinstance(match, dict) or not any(k in match for k in MATCH_TYPES):
            _fail(f"rule {rid}: match needs one of {', '.join(MATCH_TYPES)}")
    return rules


def load_rules(path: str | Path | None = None) -> dict[str, Any]:
    """Load rules from ``path``, or the copy packaged with the CLI."""
    try:
        if path is None:
            text = (
                resources.files("metascrub_cli").joinpath("data", "rules.json").read_text("utf-8")
            )
        else:
            text = Path(path).read_text(encoding="utf-8")
        rules = json.loads(text)
    except (OSError, json.JSONDecodeError) as err:
        raise RulesError(f"Could not load the rules: {err}") from err
    return validate_rules(rules)
