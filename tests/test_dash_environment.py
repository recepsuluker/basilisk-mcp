"""dash.environment: epoch validation and the event sent to the dashboard."""

import json
from datetime import datetime, timedelta, timezone

import pytest

from basilisk_mcp import dash


def emitted(capsys):
    return [json.loads(line[len(dash.SENTINEL):]) for line in capsys.readouterr().out.split("\n") if line]


@pytest.mark.parametrize("epoch, expected", [
    ("2026-12-25T12:00:00Z", "2026-12-25T12:00:00Z"),
    ("2026-12-25T12:00:00", "2026-12-25T12:00:00Z"),
    ("2026-12-25T15:00:00.250+03:00", "2026-12-25T12:00:00.250000Z"),
    (datetime(2026, 12, 25, 12), "2026-12-25T12:00:00Z"),
    (datetime(2026, 12, 25, 15, tzinfo=timezone(timedelta(hours=3))), "2026-12-25T12:00:00Z"),
])
def test_environment_emits_the_epoch_in_utc(monkeypatch, capsys, epoch, expected):
    monkeypatch.setenv("BSK_DASH", "1")
    dash.environment(epoch)
    assert emitted(capsys) == [{"t": "env", "central_body": "earth", "epoch_utc": expected}]


def test_environment_is_silent_outside_the_dashboard(monkeypatch, capsys):
    monkeypatch.delenv("BSK_DASH", raising=False)
    assert dash.environment("2026-12-25T12:00:00Z") is None
    assert capsys.readouterr().out == ""


@pytest.mark.parametrize("epoch, error", [
    ("", ValueError), ("25 December 2026", ValueError), ("2026-02-30T00:00:00Z", ValueError),
    ("0001-01-01T00:00:00+03:00", ValueError), (1798200000, TypeError), (None, TypeError),
])
def test_environment_rejects_a_bad_epoch(monkeypatch, capsys, epoch, error):
    monkeypatch.setenv("BSK_DASH", "1")
    with pytest.raises(error, match="epoch_utc"):
        dash.environment(epoch)
    assert capsys.readouterr().out == ""
