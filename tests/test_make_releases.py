import importlib.util
from pathlib import Path

ROOT = Path(__file__).parents[1]
spec = importlib.util.spec_from_file_location("make_releases", ROOT / "tools" / "make_releases.py")
make_releases = importlib.util.module_from_spec(spec)
spec.loader.exec_module(make_releases)


def test_only_dated_versions_become_releases():
    text = "# Changelog\n\n## 1.1.0 — unreleased\n\n- new\n\n## 1.0.0 — 2026-01-02\n\n- first\n- second\n"
    assert make_releases.versions(text) == [("1.0.0", "2026-01-02", "- first\n- second")]


def test_changelog_is_newest_first_and_complete():
    found = [version for version, _, _ in make_releases.versions((ROOT / "CHANGELOG.md").read_text(encoding="utf-8"))]
    assert found == sorted(found, key=lambda v: tuple(map(int, v.split("."))), reverse=True)
    assert {"0.7.0", "0.1.0"} <= set(found)
