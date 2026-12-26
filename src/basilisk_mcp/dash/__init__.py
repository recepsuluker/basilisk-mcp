"""Helpers that connect a plain Basilisk script to the basilisk-mcp dashboard.

Everything here is optional and degrades gracefully: run the same script with plain
``python`` and ``param`` returns its default, ``watch`` still creates a recorder,
``run`` executes the whole simulation, and nothing is printed.

    from basilisk_mcp.dash import param, watch, run, event, environment

    dt = param("dt_s", 10.0, min=0.1, max=60)
    environment("2026-12-25T12:00:00Z")  # UTC at simulation time 0
    ...
    rec = watch(sim, "dynTask", sc.scStateOutMsg, ["r_BN_N", "v_BN_N"], label="spacecraft")
    sim.InitializeSimulation()
    run(sim, 6000.0)

Inside the dashboard, ``param`` values come from the Parameters panel, watched
messages are streamed to the live plots while the simulation runs, and ``run`` honours
the Pause / Resume / Stop buttons between chunks of simulated time. ``environment``
states the UTC epoch of the run, so Orbit Review can compute Earth rotation and Sun direction.
"""

from __future__ import annotations

import json
import os
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

__all__ = ["active", "param", "on_change", "watch", "run", "event", "environment", "burn", "apply_burn", "progress",
           "vizard", "run_dir"]

SENTINEL = "\x1eDASH "
#: Most samples of one watched message sent to the dashboard per chunk.
MAX_POINTS_PER_CHUNK = 400

_params: dict[str, dict] = {}
_callbacks: dict[str, list] = {}
_watches: list[dict] = []
#: Called with (sim, stop time [s]) before a chunked run; the launcher sizes its Vizard recording with it.
_horizon: list = []
_overrides: dict | None = None
_control_seq = 0


def active() -> bool:
    """True when the script was started by the dashboard."""
    return os.environ.get("BSK_DASH") == "1"


def run_dir() -> Path | None:
    """Folder of the current dashboard run (None outside the dashboard)."""
    value = os.environ.get("BSK_DASH_RUN_DIR")
    return Path(value) if value else None


def _emit(kind: str, **payload) -> None:
    if not active():
        return
    sys.stdout.flush()
    sys.stdout.write(SENTINEL + json.dumps({"t": kind, **payload}, allow_nan=False, default=_jsonable) + "\n")
    sys.stdout.flush()


def _jsonable(value):
    try:
        return value.tolist()
    except AttributeError:
        return str(value)


def _load_overrides() -> dict:
    global _overrides
    if _overrides is None:
        _overrides = {}
        path = os.environ.get("BSK_DASH_PARAMS")
        if path and os.path.isfile(path):
            with open(path, encoding="utf-8") as handle:
                _overrides = json.load(handle)
    return _overrides


def _coerce(value, default):
    if isinstance(default, bool):
        if isinstance(value, str):
            return value.strip().lower() in ("1", "true", "yes", "on")
        return bool(value)
    if isinstance(default, int):
        return int(float(value))
    if isinstance(default, float):
        return float(value)
    return type(default)(value) if default is not None else value


def param(name: str, default, *, min=None, max=None, step=None, description: str = "", on_change=None):  # noqa: A002
    """Declare a tunable value. Returns the dashboard's value for ``name``, else ``default``."""
    value = default
    overrides = _load_overrides()
    if name in overrides:
        try:
            value = _coerce(overrides[name], default)
        except (TypeError, ValueError):
            value = default
    if min is not None and value < min:
        value = min
    if max is not None and value > max:
        value = max
    _params[name] = {"name": name, "default": default, "value": value, "min": min, "max": max, "step": step,
                     "description": description}
    if on_change is not None:
        _callbacks.setdefault(name, []).append(on_change)
    _emit("param", **_params[name], live=name in _callbacks)
    return value


def on_change(name: str):
    """Decorator: call the function with the new value when ``name`` is changed during a paused run."""
    def register(function):
        _callbacks.setdefault(name, []).append(function)
        if name in _params:
            _emit("param", **_params[name], live=True)
        return function
    return register


def watch(sim, task_name: str, message, fields, *, label: str | None = None, sample_s: float | None = None):
    """Record ``fields`` of an output message and stream them to the live plots.

    Creates a Basilisk recorder for ``message``, adds it to ``task_name`` and returns it,
    so the script can keep using ``recorder.times()`` and ``recorder.<field>`` afterwards.
    """
    from Basilisk.utilities import macros

    if isinstance(fields, str):
        fields = [fields]
    recorder = message.recorder(macros.sec2nano(sample_s)) if sample_s else message.recorder()
    sim.AddModelToTask(task_name, recorder)
    label = label or f"watch{len(_watches) + 1}"
    _watches.append({"label": label, "recorder": recorder, "fields": list(fields), "sent": 0})
    _emit("watch", label=label, fields=list(fields))
    return recorder


def _flush_watches() -> None:
    if not active():
        return
    for item in _watches:
        recorder = item["recorder"]
        times = recorder.times()
        total = len(times)
        start = item["sent"]
        if total <= start:
            continue
        stride = max(1, -(-(total - start) // MAX_POINTS_PER_CHUNK))
        index = list(range(start, total, stride))
        if index[-1] != total - 1:
            index.append(total - 1)
        data = {}
        for name in item["fields"]:
            values = getattr(recorder, name)
            data[name] = [_row(values[i]) for i in index]
        item["sent"] = total
        _emit("data", label=item["label"], time=[float(times[i]) * 1e-9 for i in index], fields=data)


def _row(value):
    try:
        return [float(x) for x in value]
    except TypeError:
        return float(value)


def _read_control() -> dict:
    path = os.environ.get("BSK_DASH_CONTROL")
    if not path:
        return {}
    try:
        with open(path, encoding="utf-8") as handle:
            return json.load(handle)
    except (OSError, ValueError):
        return {}


def _apply_changes(control: dict) -> None:
    global _control_seq
    if control.get("seq", 0) <= _control_seq:
        return
    _control_seq = control.get("seq", 0)
    for name, raw in (control.get("params") or {}).items():
        info = _params.get(name)
        if info is None:
            continue
        try:
            value = _coerce(raw, info["default"])
        except (TypeError, ValueError):
            continue
        if value == info["value"]:
            continue
        info["value"] = value
        applied = False
        for callback in _callbacks.get(name, []):
            callback(value)
            applied = True
        _emit("param_applied", name=name, value=value, applied=applied)


def _checkpoint(sim_time_s: float) -> bool:
    """Handle Pause / Resume / Stop. Returns False when the run should stop."""
    if not active():
        return True
    control = _read_control()
    _apply_changes(control)
    if control.get("action") == "pause":
        _emit("paused", time=sim_time_s)
        while True:
            time.sleep(0.15)
            control = _read_control()
            if control.get("action") != "pause":
                break
        _apply_changes(control)
        if control.get("action") != "stop":
            _emit("resumed", time=sim_time_s)
    if control.get("action") == "stop":
        _emit("stopped", time=sim_time_s)
        return False
    return True


def run(sim, stop_time_s: float, *, start_time_s: float = 0.0, chunks: int = 200, initialize: bool = False) -> bool:
    """Execute ``sim`` up to ``stop_time_s`` [s], streaming watched data to the dashboard.

    The simulation is advanced in ``chunks`` equal pieces. Between pieces the live plots
    are updated and Pause / Resume / Stop and parameter changes are handled. Call it
    several times with increasing ``stop_time_s`` to run mission segments; pass
    ``start_time_s`` equal to the previous stop time. Returns False if the user pressed Stop.
    """
    from Basilisk.utilities import macros

    if initialize:
        sim.InitializeSimulation()
    if not active():
        sim.ConfigureStopTime(macros.sec2nano(stop_time_s))
        sim.ExecuteSimulation()
        return True
    for prepare in _horizon:
        prepare(sim, stop_time_s)
    chunks = max(1, int(chunks))
    span = stop_time_s - start_time_s
    _emit("span", start=start_time_s, stop=stop_time_s)
    for k in range(1, chunks + 1):
        now = stop_time_s if k == chunks else start_time_s + span * k / chunks
        sim.ConfigureStopTime(macros.sec2nano(now))
        sim.ExecuteSimulation()
        _flush_watches()
        _emit("progress", time=now, stop=stop_time_s, fraction=k / chunks)
        if not _checkpoint(now):
            return False
    return True


def progress(sim_time_s: float, stop_time_s: float) -> None:
    """Report progress by hand (for scripts that call ``ExecuteSimulation`` themselves)."""
    _flush_watches()
    _emit("progress", time=sim_time_s, stop=stop_time_s, fraction=sim_time_s / stop_time_s if stop_time_s else 1.0)


def event(name: str, time_s: float, kind: str = "event") -> None:
    """Mark a moment on the dashboard timeline (a burn, an eclipse entry, a mode change...)."""
    _emit("event", name=str(name), time=float(time_s), category=str(kind))


def environment(epoch_utc: str | datetime) -> None:
    """State the UTC epoch of simulation time 0 for an Earth-centered run.

    ``epoch_utc`` is an ISO 8601 string such as ``"2026-12-25T12:00:00Z"`` or a ``datetime``;
    without a UTC offset it is taken as UTC. Orbit Review uses it to compute Earth rotation
    (GMST) and an analytic Sun direction for the ground track, station passes and eclipses.
    It does not change the simulation. Raises TypeError or ValueError for an invalid epoch.
    """
    if isinstance(epoch_utc, str):
        # Python < 3.11 only reads fractions of 3 or 6 digits.
        text = re.sub(r"\.(\d+)", lambda m: "." + (m.group(1) + "000000")[:6], epoch_utc.strip())
        try:
            epoch = datetime.fromisoformat(text[:-1] + "+00:00" if text[-1:] in ("Z", "z") else text)
        except ValueError:
            raise ValueError(f"epoch_utc must be an ISO 8601 date and time such as '2026-12-25T12:00:00Z', "
                             f"got {epoch_utc!r}") from None
    elif isinstance(epoch_utc, datetime):
        epoch = epoch_utc
    else:
        raise TypeError(f"epoch_utc must be an ISO 8601 string or a datetime, got {type(epoch_utc).__name__}")
    if epoch.utcoffset() is None:
        epoch = epoch.replace(tzinfo=timezone.utc)  # noqa: UP017 - this file also runs on Python < 3.11
    try:
        epoch = epoch.astimezone(timezone.utc)  # noqa: UP017
    except OverflowError:
        raise ValueError(f"epoch_utc is out of range: {epoch_utc!r}") from None
    _emit("env", central_body="earth", epoch_utc=epoch.replace(tzinfo=None).isoformat() + "Z")


def burn(name: str, time_s: float, dv_mps: float, *, dv_prn_mps=None, isp_s: float | None = None,
         mass_kg: float | None = None) -> None:
    """Report an executed burn to the Delta-V panel, the timeline and the Events tab.

    ``dv_mps`` is the magnitude, ``dv_prn_mps`` the optional [prograde, radial, normal] vector and
    ``mass_kg`` the mass before the burn. Only reports: use ``apply_burn`` to change the velocity.
    """
    _emit("burn", name=str(name), time=float(time_s), dv_mps=abs(float(dv_mps)),
          dv_prn_mps=None if dv_prn_mps is None else [float(x) for x in dv_prn_mps],
          isp_s=None if isp_s is None else float(isp_s), mass_kg=None if mass_kg is None else float(mass_kg))


def apply_burn(sc, name: str, time_s: float, dv_prn_mps, *, isp_s: float | None = None,
               mass_kg: float | None = None) -> float:
    """Change the velocity of spacecraft ``sc`` by ``dv_prn_mps`` now, report it and return the delta-v [m/s].

    Call it between two ``run`` calls, after ``InitializeSimulation``; ``time_s`` is the current
    simulation time. The vector is [prograde, radial, normal]: along the velocity, the position and
    the orbit normal relative to the central body at the origin of the simulation. The method is that of
    Basilisk's scenarioOrbitManeuver. The simulated mass is not changed; ``isp_s`` and ``mass_kg``
    (before the burn) are only used for the propellant shown in the dashboard.
    """
    import numpy as np

    prograde, radial, normal = (float(x) for x in dv_prn_mps)
    position = sc.dynManager.getStateObject(sc.hub.nameOfHubPosition)
    velocity = sc.dynManager.getStateObject(sc.hub.nameOfHubVelocity)
    r = np.array(position.getState(), dtype=float).flatten()
    v = np.array(velocity.getState(), dtype=float).flatten()
    h = np.cross(r, v)
    dv = prograde * v / np.linalg.norm(v) + radial * r / np.linalg.norm(r) + normal * h / np.linalg.norm(h)
    velocity.setState(v + dv)
    size = float(np.linalg.norm(dv))
    burn(name, time_s, size, dv_prn_mps=[prograde, radial, normal], isp_s=isp_s, mass_kg=mass_kg)
    return size


def vizard(sim, task_name: str, spacecraft, **kwargs):
    """Record a Vizard file for this run so the dashboard's *Open in Vizard* button works.

    Thin wrapper around ``vizSupport.enableUnityVisualization``; extra keyword arguments
    are passed through. Outside the dashboard the file is written next to the script.
    """
    from Basilisk.utilities import vizSupport

    if run_dir() is not None:
        # The dashboard launcher fills in saveFile (a file in the run folder) and reports it.
        return vizSupport.enableUnityVisualization(sim, task_name, spacecraft, **kwargs)
    target = os.path.splitext(os.path.abspath(sys.argv[0]))[0]
    return vizSupport.enableUnityVisualization(sim, task_name, spacecraft, saveFile=target, **kwargs)
