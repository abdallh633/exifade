"""Smoke tests: the package imports and the CLI runs."""

import json
import re
from pathlib import Path

from typer.testing import CliRunner

from metascrub_cli import __version__
from metascrub_cli.main import app

runner = CliRunner()


def test_version_command_prints_version() -> None:
    result = runner.invoke(app, ["version"])
    assert result.exit_code == 0
    assert result.output.strip() == f"metascrub {__version__}"


def test_versions_are_in_step() -> None:
    """The package version, the pyproject version and the web app's version all match."""
    root = Path(__file__).resolve().parents[2]
    pyproject = (root / "cli" / "pyproject.toml").read_text(encoding="utf-8")
    match = re.search(r'^version = "([^"]+)"', pyproject, re.MULTILINE)
    assert match is not None
    web = json.loads((root / "web" / "package.json").read_text(encoding="utf-8"))
    assert __version__ == match.group(1) == web["version"] == "1.0.0"


def test_shared_rules_file_is_readable() -> None:
    rules_path = Path(__file__).resolve().parents[2] / "shared" / "rules.json"
    data = json.loads(rules_path.read_text(encoding="utf-8"))
    assert data["version"] == 1
    assert isinstance(data["rules"], list)
