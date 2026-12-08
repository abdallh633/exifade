"""The scan / clean commands, run through Typer's CliRunner."""

from __future__ import annotations

import json
import shutil
from pathlib import Path

import pytest
from conftest import IMAGES_DIR
from typer.testing import CliRunner

from metascrub_cli.main import app
from metascrub_cli.reader import read_metadata
from metascrub_cli.rules import load_rules
from metascrub_cli.verify import verify_clean

runner = CliRunner()
RULES = load_rules()


def _copy(tmp: Path, *names: str) -> Path:
    folder = tmp / "photos"
    folder.mkdir(exist_ok=True)
    for name in names:
        shutil.copy(IMAGES_DIR / name, folder / name)
    return folder


# ---------------------------------------------------------------- scan


def test_scan_text_output() -> None:
    result = runner.invoke(app, ["scan", str(IMAGES_DIR / "gps_full.jpg")])
    assert result.exit_code == 2
    assert "CRITICAL" in result.stdout
    assert "SN-TEST-0001 +2 more" in result.stdout
    assert "48.85840, 2.29450" in result.stdout
    assert "Summary" in result.stdout


def test_scan_json_is_only_json_on_stdout(tmp_path: Path) -> None:
    folder = _copy(tmp_path, "gps_full.jpg", "clean.png", "not_image.txt")
    result = runner.invoke(app, ["scan", str(folder), "--json"])
    data = json.loads(result.stdout)  # fails if anything else is on stdout
    assert [Path(d["path"]).name for d in data] == ["clean.png", "gps_full.jpg"]
    gps = data[1]
    assert set(gps) >= {
        "path",
        "type",
        "assessable",
        "score",
        "level",
        "findings",
        "gps",
        "hasThumbnail",
        "trailer",
        "malformed",
    }
    assert gps["level"] == "critical" and gps["score"] == 100
    assert gps["findings"][0]["id"] == "gps-location"
    assert gps["gps"]["latitude"] == pytest.approx(48.8584)
    assert gps["hasThumbnail"] is True
    assert result.exit_code == 2


@pytest.mark.parametrize(
    ("names", "code"),
    [
        (["clean.jpg", "clean.png"], 0),
        (["device_only.jpg"], 0),  # medium only
        (["clean.jpg", "with_iptc.jpg"], 2),  # high
        (["bad_length.jpg"], 1),  # unreadable
        (["bad_length.jpg", "gps_only.jpg"], 2),  # high/critical wins over errors
    ],
)
def test_scan_exit_codes(tmp_path: Path, names: list[str], code: int) -> None:
    folder = _copy(tmp_path, *names)
    assert runner.invoke(app, ["scan", str(folder)]).exit_code == code


def test_scan_missing_path_is_an_error(tmp_path: Path) -> None:
    result = runner.invoke(app, ["scan", str(tmp_path / "nope.jpg")])
    assert result.exit_code == 1
    assert "no such file" in result.stderr


def test_scan_explicit_non_image_is_an_error() -> None:
    result = runner.invoke(app, ["scan", str(IMAGES_DIR / "not_image.txt"), "--json"])
    assert result.exit_code == 1
    assert json.loads(result.stdout)[0]["error"] == "unsupported"


def test_scan_skips_hidden_files_and_non_images(tmp_path: Path) -> None:
    folder = _copy(tmp_path, "clean.jpg", "not_image.txt")
    shutil.copy(IMAGES_DIR / "gps_full.jpg", folder / ".hidden.jpg")
    result = runner.invoke(app, ["scan", str(folder), "--json"])
    assert [Path(d["path"]).name for d in json.loads(result.stdout)] == ["clean.jpg"]
    assert result.exit_code == 0


def test_scan_takes_images_by_content_not_extension(tmp_path: Path) -> None:
    folder = tmp_path / "photos"
    folder.mkdir()
    shutil.copy(IMAGES_DIR / "gps_only.jpg", folder / "renamed.dat")
    data = json.loads(runner.invoke(app, ["scan", str(folder), "--json"]).stdout)
    assert data[0]["type"] == "jpeg"


def test_scan_recursive(tmp_path: Path) -> None:
    folder = _copy(tmp_path, "clean.jpg")
    (folder / "sub").mkdir()
    shutil.copy(IMAGES_DIR / "gps_only.jpg", folder / "sub" / "deep.jpg")
    flat = json.loads(runner.invoke(app, ["scan", str(folder), "--json"]).stdout)
    deep = json.loads(runner.invoke(app, ["scan", str(folder), "-r", "--json"]).stdout)
    assert len(flat) == 1 and len(deep) == 2


def test_scan_with_custom_rules(tmp_path: Path) -> None:
    rules = json.loads(json.dumps(RULES))
    for rule in rules["rules"]:
        rule["weight"] = 0 if rule["id"] != "gps-location" else rule["weight"]
        if rule["id"] == "gps-location":
            rule["severity"] = "low"
    path = tmp_path / "rules.json"
    path.write_text(json.dumps(rules), encoding="utf-8")
    result = runner.invoke(app, ["scan", str(IMAGES_DIR / "gps_only.jpg"), "--rules", str(path)])
    assert result.exit_code == 2  # score 50 is still "high" by the levels
    bad = tmp_path / "bad.json"
    bad.write_text("{}", encoding="utf-8")
    result = runner.invoke(app, ["scan", str(IMAGES_DIR / "gps_only.jpg"), "--rules", str(bad)])
    assert result.exit_code == 1


# ---------------------------------------------------------------- clean


def test_clean_writes_verified_files_with_the_right_names(tmp_path: Path) -> None:
    folder = _copy(tmp_path, "gps_full.jpg", "text_chunks.png", "exif.webp", "png_as_jpg.jpg")
    out = tmp_path / "out"
    result = runner.invoke(app, ["clean", str(folder), "--out", str(out)])
    assert result.exit_code == 0, result.stdout
    names = sorted(p.name for p in out.iterdir())
    assert names == [
        "exif_clean.webp",
        "gps_full_clean.jpg",
        "png_as_jpg_clean.png",  # the real type wins over the extension
        "text_chunks_clean.png",
    ]
    for path in out.iterdir():
        assert verify_clean(path.read_bytes(), RULES).clean
    assert "gps_full.jpg → gps_full_clean.jpg" in result.stdout
    assert "removed: EXIF, thumbnail" in result.stdout
    # Originals are untouched.
    assert (folder / "gps_full.jpg").read_bytes() == (IMAGES_DIR / "gps_full.jpg").read_bytes()


def test_clean_refuses_out_inside_an_input_folder(tmp_path: Path) -> None:
    folder = _copy(tmp_path, "gps_full.jpg")
    for out in (folder, folder / "cleaned"):
        result = runner.invoke(app, ["clean", str(folder), "--out", str(out)])
        assert result.exit_code == 1
        assert "inside the input folder" in result.stderr
    assert sorted(p.name for p in folder.iterdir()) == ["gps_full.jpg"]


def test_clean_never_overwrites(tmp_path: Path) -> None:
    folder = _copy(tmp_path, "gps_full.jpg")
    out = tmp_path / "out"
    out.mkdir()
    (out / "gps_full_clean.jpg").write_bytes(b"keep me")
    result = runner.invoke(app, ["clean", str(folder), "--out", str(out)])
    assert result.exit_code == 0
    assert (out / "gps_full_clean.jpg").read_bytes() == b"keep me"
    assert (out / "gps_full_clean (2).jpg").exists()


def test_clean_dry_run_writes_nothing(tmp_path: Path) -> None:
    folder = _copy(tmp_path, "gps_full.jpg")
    out = tmp_path / "out"
    result = runner.invoke(app, ["clean", str(folder), "--out", str(out), "--dry-run"])
    assert result.exit_code == 0
    assert "would write gps_full_clean.jpg" in result.stdout
    assert not out.exists()


def test_clean_recursive_keeps_subfolders(tmp_path: Path) -> None:
    folder = _copy(tmp_path, "clean.jpg")
    (folder / "2024" / "may").mkdir(parents=True)
    shutil.copy(IMAGES_DIR / "gps_only.jpg", folder / "2024" / "may" / "trip.jpg")
    out = tmp_path / "out"
    result = runner.invoke(app, ["clean", str(folder), "--out", str(out), "--recursive"])
    assert result.exit_code == 0
    assert (out / "clean_clean.jpg").exists()
    assert (out / "2024" / "may" / "trip_clean.jpg").exists()


def test_clean_skips_non_images_in_folders(tmp_path: Path) -> None:
    folder = _copy(tmp_path, "clean.jpg", "not_image.txt")
    out = tmp_path / "out"
    result = runner.invoke(app, ["clean", str(folder), "--out", str(out)])
    assert result.exit_code == 0
    assert [p.name for p in out.iterdir()] == ["clean_clean.jpg"]
    assert "Skipped 1 file" in result.stdout


def test_clean_reports_damaged_files_as_errors(tmp_path: Path) -> None:
    folder = _copy(tmp_path, "bad_length.jpg", "truncated.jpg")
    out = tmp_path / "out"
    result = runner.invoke(app, ["clean", str(folder), "--out", str(out), "--json"])
    assert result.exit_code == 1
    data = {Path(d["path"]).name: d for d in json.loads(result.stdout)}
    assert data["bad_length.jpg"]["ok"] is False
    assert data["truncated.jpg"]["ok"] is True
    assert data["truncated.jpg"]["method"] == "lossless-partial"
    assert [p.name for p in out.iterdir()] == ["truncated_clean.jpg"]


def test_clean_options(tmp_path: Path) -> None:
    folder = _copy(tmp_path, "orientation_6.jpg", "with_icc.jpg")
    out = tmp_path / "out"
    args = ["clean", str(folder), "--out", str(out)]
    result = runner.invoke(app, [*args, "--no-keep-orientation", "--no-keep-color-profile"])
    assert result.exit_code == 0
    assert read_metadata((out / "orientation_6_clean.jpg").read_bytes()).orientation is None
    assert "APP2:icc" not in read_metadata((out / "with_icc_clean.jpg").read_bytes()).containers


def test_clean_heic_is_unsupported(tmp_path: Path) -> None:
    path = tmp_path / "photo.heic"
    path.write_bytes(b"\0\0\0\x18ftypheic" + b"\0" * 40)
    result = runner.invoke(app, ["clean", str(path), "--out", str(tmp_path / "out")])
    assert result.exit_code == 1
    assert "losslessly" in result.stdout


def test_files_over_the_size_limit_are_skipped(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr("metascrub_cli.main.MAX_FILE_BYTES", 1000)
    result = runner.invoke(app, ["scan", str(IMAGES_DIR / "gps_full.jpg"), "--json"])
    assert result.exit_code == 1
    assert "larger than" in json.loads(result.stdout)[0]["error"]
