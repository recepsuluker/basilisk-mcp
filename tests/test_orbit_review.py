"""Orbit Review integration smoke tests; no network, GUI or provider calls."""

from basilisk_mcp.cli import build_parser
from basilisk_mcp.orbit_review.build import render_page
from basilisk_mcp.orbit_review.review import History, Local, providers


def test_orbit_review_cli_and_export(tmp_path):
    destination = tmp_path / "review.html"
    args = build_parser().parse_args(["--data-dir", str(tmp_path), "orbit-review", "--export-html", str(destination)])
    assert args.func(args) == 0
    text = destination.read_text(encoding="utf-8")
    assert '<html lang="en">' in text
    assert "Orbit Review" in text
    assert "Satellite.js" in text
    assert "Fleet management" in text
    assert "Mission assistant" in text
    assert "@@APP@@" not in text
    assert text == render_page()


def test_viewer_is_local_and_provider_configuration_is_opt_in(tmp_path, monkeypatch):
    for key in ("OPENAI_API_KEY", "ANTHROPIC_API_KEY", "ORBIT_OPENAI_MODEL", "ORBIT_CLAUDE_MODEL"):
        monkeypatch.delenv(key, raising=False)
    assert not any(p["ready"] for p in providers().values())
    with Local(History(tmp_path)) as server:
        assert server.server_address[0] == "127.0.0.1"
        assert server.data.listing() == []
        assert server.token not in server.page.decode("utf-8")
        assert server.snapshot is None


def test_unknown_run_is_an_error_message(tmp_path, capsys):
    args = build_parser().parse_args(["--data-dir", str(tmp_path), "orbit-review", "--run", "dashboard/9999",
                                      "--no-browser"])
    assert args.func(args) == 2
    assert "dashboard/9999" in capsys.readouterr().err


def test_opens_the_latest_recording_unless_the_demo_is_requested(tmp_path, monkeypatch, capsys):
    opened = []
    monkeypatch.setattr(Local, "url", lambda self, run=None, time=None: opened.append(run) or "http://127.0.0.1/")
    monkeypatch.setattr(Local, "serve_forever", lambda self, *a: None)
    monkeypatch.setattr(History, "listing", lambda self: [{"id": "dashboard/0002"}, {"id": "dashboard/0001"}])
    for option in ([], ["--latest"], ["--demo"]):
        args = build_parser().parse_args(["--data-dir", str(tmp_path), "orbit-review", "--no-browser", *option])
        assert args.func(args) == 0
    assert opened == ["dashboard/0002", "dashboard/0002", None]
