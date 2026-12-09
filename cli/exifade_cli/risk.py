"""Privacy risk engine: MetadataResult + rules -> RiskReport, exactly as described in
shared/RULES.md (Python port of web/src/core/risk.js)."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from .reader import Field, MetadataResult
from .units import format_size, to_fixed, with_unit

SEVERITIES = ("low", "medium", "high", "critical")
MAX_SCORE = 100
MAX_EVIDENCE_LENGTH = 80
OTHER_GROUP = "other"
TECHNICAL_GROUP = "technical"


@dataclass
class Finding:
    id: str
    icon: str
    title: str
    explanation: str
    advice: str
    severity: str
    weight: int
    category: str
    matched_fields: list[str]
    evidence: str


@dataclass
class RiskReport:
    assessable: bool
    score: int
    level: str | None
    findings: list[Finding] = field(default_factory=list)
    counts: dict[str, int] = field(default_factory=dict)
    groups: dict[str, list[Field]] = field(default_factory=dict)


def _rank(severity: str) -> int:
    return SEVERITIES.index(severity) if severity in SEVERITIES else -1


def _evidence(main: str, suffix: str = "") -> str:
    """Cut to MAX_EVIDENCE_LENGTH code points, keeping the "+N more" suffix intact."""
    room = MAX_EVIDENCE_LENGTH - len(suffix)
    head = main[: room - 1] + "…" if len(main) > room else main
    return head + suffix


@dataclass
class _Tables:
    technical_sources: set[str]
    technical_keys: set[str]
    category_of: dict[str, str]


def _prepare(rules: dict[str, Any]) -> _Tables:
    category_of: dict[str, str] = {}
    for name, category in (rules.get("categories") or {}).items():
        for key in category.get("keys") or []:
            category_of.setdefault(key.lower(), name)
    return _Tables(
        {s.lower() for s in rules.get("technicalSources") or []},
        {k.lower() for k in rules.get("technicalKeys") or []},
        category_of,
    )


def _is_technical(f: Field, tables: _Tables) -> bool:
    return f.source.lower() in tables.technical_sources or f.key.lower() in tables.technical_keys


def _js_value_text(value: Any) -> str:
    return "" if value is None else str(value)


def _evaluate(
    rule: dict[str, Any], result: MetadataResult, candidates: list[Field]
) -> tuple[bool, list[Field], str]:
    match = rule.get("match") or {}

    any_field = match.get("anyField")
    if isinstance(any_field, list):
        order = {}
        for i, key in enumerate(any_field):
            order[key.lower()] = i  # like JS new Map(): a repeated key keeps the last index
        sources = match.get("sources")
        wanted = {s.lower() for s in sources} if isinstance(sources, list) else None
        hits = [
            f
            for f in candidates
            if f.key.lower() in order and (wanted is None or f.source.lower() in wanted)
        ]
        hits.sort(key=lambda f: order[f.key.lower()])  # stable: file order breaks ties
        if not hits:
            return False, [], ""
        first = with_unit(hits[0].key, hits[0].display or _js_value_text(hits[0].value))
        more = f" +{len(hits) - 1} more" if len(hits) > 1 else ""
        return True, hits, _evidence(first, more)

    flag = match.get("flag")
    if flag == "gps":
        if result.gps is None:
            return False, [], ""
        lat, lon = result.gps.latitude, result.gps.longitude
        return True, [], f"{to_fixed(lat, 4)}, {to_fixed(lon, 4)}"
    if flag == "thumbnail":
        if not result.has_thumbnail:
            return False, [], ""
        return True, [], format_size(result.thumbnail_bytes)
    if flag == "trailer":
        if result.trailer is None:
            return False, [], ""
        return True, [], f"{result.trailer.length} bytes"

    container = match.get("container")
    if isinstance(container, list):
        wanted_labels = set(container)
        found: list[str] = []
        for label in result.containers:
            if label in wanted_labels and label not in found:
                found.append(label)
        if not found:
            return False, [], ""
        return True, [], _evidence(", ".join(found))

    return False, [], ""  # unknown match type: never matches


def level_for_score(score: int, levels: list[dict[str, Any]]) -> str:
    """The level with the highest ``min`` that is <= score ('low' if none)."""
    best_name, best_min = "low", -1
    for level in levels or []:
        if level["min"] <= score and level["min"] > best_min:
            best_name, best_min = level["name"], level["min"]
    return best_name


def _group_fields(fields: list[Field], rules: dict[str, Any], tables: _Tables) -> dict:
    groups: dict[str, list[Field]] = {name: [] for name in rules.get("categories") or {}}
    groups.setdefault(OTHER_GROUP, [])
    groups[TECHNICAL_GROUP] = []
    for f in fields:
        if _is_technical(f, tables):
            groups[TECHNICAL_GROUP].append(f)
        else:
            groups[tables.category_of.get(f.key.lower(), OTHER_GROUP)].append(f)
    return groups


def _zero_counts() -> dict[str, int]:
    return {"critical": 0, "high": 0, "medium": 0, "low": 0}


def assess_risk(result: MetadataResult, rules: dict[str, Any]) -> RiskReport:
    """Assess the privacy risk of a metadata result (algorithm: shared/RULES.md)."""
    tables = _prepare(rules)
    fields = list(result.fields) if result is not None else []
    groups = _group_fields(fields, rules, tables)
    if result is None or not result.ok:
        return RiskReport(False, 0, None, [], _zero_counts(), groups)

    candidates = [f for f in fields if not _is_technical(f, tables)]
    findings: list[Finding] = []
    for rule in rules.get("rules") or []:
        matched, hits, evidence = _evaluate(rule, result, candidates)
        if not matched:
            continue
        keys: list[str] = []
        for f in hits:
            if f.key not in keys:
                keys.append(f.key)
        findings.append(
            Finding(
                id=rule["id"],
                icon=rule.get("icon", ""),
                title=rule.get("title", ""),
                explanation=rule.get("explanation", ""),
                advice=rule.get("advice", ""),
                severity=rule["severity"],
                weight=rule["weight"],
                category=rule["category"],
                matched_fields=keys,
                evidence=evidence,
            )
        )

    findings.sort(key=lambda f: (-_rank(f.severity), -f.weight, f.id))
    score = min(MAX_SCORE, sum(f.weight for f in findings))
    score_level = level_for_score(score, rules.get("levels") or [])
    top = findings[0].severity if findings else "low"
    level = top if _rank(top) > _rank(score_level) else score_level

    counts = _zero_counts()
    for f in findings:
        counts[f.severity] += 1
    return RiskReport(True, score, level, findings, counts, groups)
