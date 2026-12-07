"""Smoke tests: the package imports and the CLI runs."""

import json
from pathlib import Path

from typer.testing import CliRunner

from metascrub_cli import __version__
from metascrub_cli.main import app

runner = CliRunner()


def test_version_command_prints_version() -> None:
    result = runner.invoke(app, ["version"])
    assert result.exit_code == 0
    assert __version__ in result.output


def test_shared_rules_file_is_readable() -> None:
    rules_path = Path(__file__).resolve().parents[2] / "shared" / "rules.json"
    data = json.loads(rules_path.read_text(encoding="utf-8"))
    assert data["version"] == 1
    assert isinstance(data["rules"], list)
