"""Delta-v budgets: textbook numbers, limits, input checks, MCP tool, dashboard API and an end-to-end run.

Textbook values are from Vallado, Fundamentals of Astrodynamics and Applications, examples 6-1
(Hohmann, 191.34411 km to 35781.34857 km) and 6-2 (bi-elliptic, 191.34411 km via 503873 km to
376310 km). Vallado rounds mu to 398600.4415 km^3/s^2 and the Earth radius to 6378.137 km; this
package uses Basilisk's 398600.436 and 6378.1366, which changes these results by less than 1e-6 relative.
The tolerance is 0.01 m/s.
"""

import io
import json
import math
import re

import numpy as np
import pytest
from mcp import Client
from starlette.testclient import TestClient

from basilisk_mcp import dash
from basilisk_mcp.config import Settings
from basilisk_mcp.dashboard.app import STATIC, create_app, ensure_starter
from basilisk_mcp.deltav import MANEUVER_FIELDS, budget
from basilisk_mcp.errors import ValidationError
from basilisk_mcp.maneuvers import hohmann
from basilisk_mcp.registry import BODY_MU_M3PS2, STANDARD_GRAVITY_MPS2
from basilisk_mcp.server import create_server
from basilisk_mcp.spec import BODY_RADIUS_KM

from .conftest import requires_basilisk
from .test_dashboard import wait_for_exit

MU = BODY_MU_M3PS2["earth"]
R_EARTH_M = BODY_RADIUS_KM["earth"] * 1000.0
TOKEN = "test-token"
LEO_GEO = {"from_altitude_km": 191.34411, "to_altitude_km": 35781.34857}
VALID = {
    "hohmann": {"from_altitude_km": 400, "to_altitude_km": 800},
    "bielliptic": {"from_altitude_km": 400, "to_altitude_km": 800, "via_altitude_km": 2000},
    "plane_change": {"altitude_km": 400, "plane_change_deg": 2},
    "combined": {"from_altitude_km": 400, "to_altitude_km": 800, "plane_change_deg": 2},
    "phasing": {"altitude_km": 800, "phase_angle_deg": 30, "revolutions": 5},
    "deorbit": {"altitude_km": 400, "perigee_altitude_km": 50},
    "custom": {"dv_mps": 10},
}


def one(kind, **fields):
    out = budget("earth", [{"type": kind, **fields}])
    return out, [b["dv_mps"] for b in out["burns"]]


# ---- textbook values and closed forms ----------------------------------------------------


def test_hohmann_matches_vallado_example_6_1():
    out, burns = one("hohmann", **LEO_GEO)
    assert burns == pytest.approx([2457.038, 1478.187], abs=0.01)
    assert out["total_dv_mps"] == pytest.approx(3935.224, abs=0.01)
    assert out["maneuvers"][0]["duration_s"] / 60.0 == pytest.approx(315.403, abs=0.01)


def test_bielliptic_matches_vallado_example_6_2():
    out, burns = one("bielliptic", from_altitude_km=191.34411, to_altitude_km=376310.0, via_altitude_km=503873.0)
    assert burns == pytest.approx([3156.233, 677.358, 70.466], abs=0.01)
    assert out["burns"][2]["dv_prn_mps"][0] < 0  # the last burn brakes
    assert out["total_dv_mps"] == pytest.approx(3904.057, abs=0.01)
    assert out["maneuvers"][0]["duration_s"] / 3600.0 == pytest.approx(593.92, abs=0.01)
    assert out["maneuvers"][0]["details"]["hohmann_dv_mps"] > out["total_dv_mps"]


def test_plane_change_is_two_v_sin_half_angle():
    out, burns = one("plane_change", altitude_km=400, plane_change_deg=30)
    v = math.sqrt(MU / (R_EARTH_M + 400e3))
    assert burns == [pytest.approx(2 * v * math.sin(math.radians(15)), rel=1e-12)]
    prograde, _radial, normal = out["burns"][0]["dv_prn_mps"]
    assert math.hypot(v + prograde, normal) == pytest.approx(v, rel=1e-12)  # the speed is unchanged


def test_combined_leo_to_geo_beats_every_other_split():
    out, _ = one("combined", **LEO_GEO, plane_change_deg=28.5)
    details = out["maneuvers"][0]["details"]
    total = out["total_dv_mps"]
    assert 4200 < total < 4300
    assert sum(details["plane_change_split_deg"]) == pytest.approx(28.5)
    assert 1.5 < details["plane_change_split_deg"][0] < 3.0  # about 2 deg belong to the first burn
    # Independent brute force with the law of cosines.
    r1, r2 = (R_EARTH_M + h * 1000 for h in LEO_GEO.values())
    v1, v2 = math.sqrt(MU / r1), math.sqrt(MU / r2)
    w1, w2 = (math.sqrt(2 * MU / r - 2 * MU / (r1 + r2)) for r in (r1, r2))
    first = np.radians(np.linspace(0, 28.5, 28501))
    brute = (np.sqrt(v1**2 + w1**2 - 2 * v1 * w1 * np.cos(first))
             + np.sqrt(v2**2 + w2**2 - 2 * v2 * w2 * np.cos(math.radians(28.5) - first)))
    assert total == pytest.approx(brute.min(), abs=1e-4)
    assert np.degrees(first[brute.argmin()]) == pytest.approx(details["plane_change_split_deg"][0], abs=0.002)
    assert total < details["dv_if_all_at_burn_2_mps"] < details["dv_if_all_at_burn_1_mps"]


def test_combined_burn_vectors_reach_the_target_plane():
    """Apply the [prograde, radial, normal] vectors at the ascending and the descending node."""
    out, _ = one("combined", **LEO_GEO, plane_change_deg=28.5)

    def apply(r, v, prn):
        h = np.cross(r, v)
        return v + prn[0] * v / np.linalg.norm(v) + prn[1] * r / np.linalg.norm(r) + prn[2] * h / np.linalg.norm(h)

    r1, r2 = (R_EARTH_M + h * 1000 for h in LEO_GEO.values())
    r = np.array([r1, 0.0, 0.0])
    v = apply(r, np.array([0.0, math.sqrt(MU / r1), 0.0]), out["burns"][0]["dv_prn_mps"])
    r, v = np.array([-r2, 0.0, 0.0]), -v * r1 / r2  # half a transfer orbit later
    v = apply(r, v, out["burns"][1]["dv_prn_mps"])
    h = np.cross(r, v)
    assert math.degrees(math.acos(h[2] / np.linalg.norm(h))) == pytest.approx(28.5, abs=1e-6)
    assert np.linalg.norm(v) == pytest.approx(math.sqrt(MU / r2), rel=1e-9)


@pytest.mark.parametrize("h1,h2", [(191.34411, 35781.34857), (800.0, 400.0)])
def test_limits_reduce_to_hohmann(h1, h2):
    expected = hohmann("earth", h1, h2, 1.0, 1.0)["total_dv_mps"]
    fields = {"from_altitude_km": h1, "to_altitude_km": h2}
    assert one("hohmann", **fields)[0]["total_dv_mps"] == expected
    assert one("combined", **fields, plane_change_deg=0)[0]["total_dv_mps"] == pytest.approx(expected, rel=1e-12)
    out, burns = one("bielliptic", **fields, via_altitude_km=max(h1, h2))
    assert out["total_dv_mps"] == pytest.approx(expected, rel=1e-9)
    assert min(burns) == pytest.approx(0.0, abs=1e-6)


@pytest.mark.parametrize("phase", [30.0, -30.0])
def test_phasing_closes_the_phase_angle(phase):
    out, burns = one("phasing", altitude_km=800, phase_angle_deg=phase, revolutions=5)
    row = out["maneuvers"][0]
    period = 2 * math.pi * math.sqrt((R_EARTH_M + 800e3) ** 3 / MU)
    assert row["duration_s"] * 360 / period == pytest.approx(5 * 360 - phase)  # target angle while waiting
    a = R_EARTH_M + 500 * (row["details"]["perigee_altitude_km"] + row["details"]["apogee_altitude_km"])
    assert 2 * math.pi * math.sqrt(a ** 3 / MU) == pytest.approx(row["details"]["phasing_period_s"])
    assert burns[0] == pytest.approx(burns[1])
    assert (out["burns"][0]["dv_prn_mps"][0] < 0) == (phase > 0)  # catch up: brake first


def test_deorbit_matches_vis_viva():
    out, burns = one("deorbit", altitude_km=400, perigee_altitude_km=50)
    r, rp = R_EARTH_M + 400e3, R_EARTH_M + 50e3
    assert burns == [pytest.approx(math.sqrt(MU / r) - math.sqrt(2 * MU / r - 2 * MU / (r + rp)), rel=1e-9)]
    assert out["burns"][0]["dv_prn_mps"][0] < 0
    assert one("deorbit", altitude_km=400, perigee_altitude_km=-50)[0]["maneuvers"][0]["duration_s"] is None


# ---- rocket equation, margin, feasibility --------------------------------------------------


def test_propellant_is_sequential_and_inverts_the_rocket_equation():
    items = [{"type": "custom", "dv_mps": 1000}, {"type": "hohmann", **VALID["hohmann"]}]
    out = budget("earth", items, margin_percent=10, isp_s=300, initial_mass_kg=1000)
    ve = STANDARD_GRAVITY_MPS2 * 300
    assert out["total_dv_mps"] == pytest.approx(1.1 * out["subtotal_dv_mps"])
    assert ve * math.log(1000 / out["final_mass_kg"]) == pytest.approx(out["total_dv_mps"], rel=1e-12)
    parts = [m["propellant_kg"] for m in out["maneuvers"]]
    assert sum(parts) + out["margin_propellant_kg"] == pytest.approx(out["propellant_kg"], rel=1e-12)
    assert out["burns"][1]["mass_before_kg"] == out["burns"][0]["mass_after_kg"]
    assert out["feasible"] is None and out["assumptions"]
    back = budget("earth", items, margin_percent=10, isp_s=300, dry_mass_kg=out["final_mass_kg"])
    assert back["initial_mass_kg"] == pytest.approx(1000, rel=1e-12)


def test_feasibility_and_remaining_delta_v():
    items = [{"type": "custom", "dv_mps": 200}]
    exact = budget("earth", items, isp_s=220, initial_mass_kg=500)["propellant_kg"]
    ve = STANDARD_GRAVITY_MPS2 * 220
    for available, feasible in ((exact, True), (exact + 5, True), (exact - 1, False), (0, False)):
        out = budget("earth", items, isp_s=220, initial_mass_kg=500, available_propellant_kg=available)
        assert out["feasible"] is feasible
        assert out["remaining_dv_mps"] == pytest.approx(ve * math.log(500 / (500 - available)) - 200, abs=1e-6)
    loaded = budget("earth", items, isp_s=220, dry_mass_kg=450, available_propellant_kg=50)
    assert loaded["initial_mass_kg"] == 500


def test_partial_input_gives_delta_v_only():
    items = [{"type": "custom", "dv_mps": 100}]
    assert budget("earth", items)["propellant_kg"] is None
    only_isp = budget("earth", items, isp_s=220)
    assert only_isp["propellant_fraction"] == pytest.approx(1 - math.exp(-100 / (STANDARD_GRAVITY_MPS2 * 220)))
    assert only_isp["propellant_kg"] is None and only_isp["warnings"]
    assert budget("earth", items, initial_mass_kg=500)["warnings"]


def test_disconnected_orbits_are_reported():
    out = budget("earth", [{"type": "hohmann", **VALID["hohmann"]}, {"type": "custom", "dv_mps": 1},
                           {"type": "deorbit", "altitude_km": 400, "perigee_altitude_km": 50}])
    assert len(out["warnings"]) == 1 and "previous orbit is at 800 km" in out["warnings"][0]


# ---- invalid input -------------------------------------------------------------------------


@pytest.mark.parametrize("item,match", [
    ("hohmann", "must be an object"),
    ({"type": "warp"}, "unknown type"),
    ({"type": ["hohmann"]}, "unknown type"),
    ({"type": "hohmann", "from_altitude_km": 400}, "needs to_altitude_km"),
    ({"type": "custom", "dv_mps": 1, "dv": 2}, "does not take dv"),
    ({"type": "custom", "dv_mps": 0}, "dv_mps"),
    ({"type": "custom", "dv_mps": True}, "dv_mps"),
    ({"type": "custom", "dv_mps": "5"}, "dv_mps"),
    ({"type": "custom", "dv_mps": float("nan")}, "dv_mps"),
    ({"type": "custom", "dv_mps": 10 ** 400}, "dv_mps"),
    ({"type": "custom", "dv_mps": 1, "name": "x" * 81}, "name"),
    ({"type": "hohmann", "from_altitude_km": 400, "to_altitude_km": 400}, "nothing to transfer"),
    ({"type": "hohmann", "from_altitude_km": -1, "to_altitude_km": 400}, "from_altitude_km"),
    ({**VALID["bielliptic"], "type": "bielliptic", "via_altitude_km": 700}, "via_altitude_km"),
    ({"type": "plane_change", "altitude_km": 400, "plane_change_deg": 181}, "plane_change_deg"),
    ({"type": "phasing", "altitude_km": 800, "phase_angle_deg": 0, "revolutions": 1}, "phase_angle_deg"),
    ({"type": "phasing", "altitude_km": 800, "phase_angle_deg": 30, "revolutions": 1.5}, "whole number"),
    ({"type": "phasing", "altitude_km": 400, "phase_angle_deg": 90, "revolutions": 1}, "below the surface"),
    ({"type": "deorbit", "altitude_km": 400, "perigee_altitude_km": 400}, "must be below"),
])
def test_bad_maneuvers_are_rejected(item, match):
    with pytest.raises(ValidationError, match=match):
        budget("earth", [item])


@pytest.mark.parametrize("kwargs", [
    {"central_body": "pluto"}, {"central_body": ["earth"]}, {"maneuvers": []}, {"maneuvers": "hohmann"},
    {"maneuvers": [{"type": "custom", "dv_mps": 1}] * 51}, {"margin_percent": -1}, {"margin_percent": None},
    {"isp_s": 0}, {"isp_s": 300, "initial_mass_kg": 0}, {"initial_mass_kg": 10, "dry_mass_kg": 5},
    {"available_propellant_kg": 5}, {"isp_s": 300, "initial_mass_kg": 10, "available_propellant_kg": 10},
    {"isp_s": 0.001, "initial_mass_kg": 10},
])
def test_bad_budgets_are_rejected(kwargs):
    with pytest.raises(ValidationError):
        budget(**{"central_body": "earth", "maneuvers": [{"type": "custom", "dv_mps": 100}], **kwargs})


# ---- dash helpers --------------------------------------------------------------------------


def test_burn_is_silent_outside_and_exact_inside_the_dashboard(monkeypatch):
    stream = io.StringIO()
    monkeypatch.setattr("sys.stdout", stream)
    monkeypatch.delenv("BSK_DASH", raising=False)
    dash.burn("a", 1, 2)
    assert stream.getvalue() == ""
    monkeypatch.setenv("BSK_DASH", "1")
    dash.burn("a", 1, -2)
    dash.burn("b", 2, 5, dv_prn_mps=np.array([3, 0, -4]), isp_s=220, mass_kg=500)
    events = [json.loads(line.removeprefix(dash.SENTINEL)) for line in stream.getvalue().split("\n") if line]
    assert events == [
        {"t": "burn", "name": "a", "time": 1.0, "dv_mps": 2.0, "dv_prn_mps": None, "isp_s": None, "mass_kg": None},
        {"t": "burn", "name": "b", "time": 2.0, "dv_mps": 5.0, "dv_prn_mps": [3.0, 0.0, -4.0], "isp_s": 220.0,
         "mass_kg": 500.0}]


# ---- MCP tool and dashboard API ------------------------------------------------------------


async def test_delta_v_budget_tool(settings):
    async with Client(create_server(settings)) as client:
        tool = {t.name: t for t in (await client.list_tools()).tools}["delta_v_budget"]
        assert tool.annotations.read_only_hint is True
        for kind, fields in MANEUVER_FIELDS.items():  # the docstring documents every type and field
            assert re.search(rf"^ *{kind} .*" + ".*".join(fields), tool.description, re.M), kind
        maneuvers = [{"type": kind, **fields} for kind, fields in VALID.items()]
        result = await client.call_tool("delta_v_budget", {"central_body": "earth", "maneuvers": maneuvers,
                                                           "isp_s": 300, "initial_mass_kg": 1000})
        assert not result.is_error, result.content[0].text
        assert result.structured_content["total_dv_mps"] == pytest.approx(budget("earth", maneuvers)["total_dv_mps"])
        bad = await client.call_tool("delta_v_budget", {"central_body": "earth", "maneuvers": [{"type": "warp"}]})
        assert bad.is_error and "INVALID_ARGUMENT" in bad.content[0].text


@pytest.fixture
def client(tmp_path):
    app = create_app(Settings(data_dir=tmp_path / "data"), tmp_path / "ws", token=TOKEN, allowed_hosts=("testserver",))
    with TestClient(app, headers={"X-Dash-Token": TOKEN}) as test_client:
        yield test_client


def test_api_budget_auth_and_errors(client):
    body = {"maneuvers": [{"type": "custom", "dv_mps": 100}], "isp_s": 220, "initial_mass_kg": 500}
    assert client.post("/api/deltav", json=body, headers={"X-Dash-Token": "wrong"}).status_code == 401
    assert client.post("/api/deltav", json=body).json() == budget("earth", **body)
    for bad in ({**body, "maneuvers": [{"type": "warp"}]}, {**body, "isp": 1}, {}, []):
        response = client.post("/api/deltav", json=bad)
        assert response.status_code == 400 and response.json()["error"]


def test_planner_offers_every_type_field_and_body():
    page = (STATIC / "index.html").read_text(encoding="utf-8")
    block = page[page.index("const DV_TYPES"):page.index("const DV_BODIES")]
    found = {kind: tuple(re.findall(r"(\w+):", fields))
             for kind, fields in re.findall(r'^  (\w+): \["[^"]+", \{(.*?)\}\]', block, re.M)}
    assert found == MANEUVER_FIELDS
    bodies = re.search(r"const DV_BODIES = (\[.*?\]);", page).group(1)
    assert set(json.loads(bodies)) == set(BODY_MU_M3PS2)


# ---- end to end (needs Basilisk) -------------------------------------------------------------


@requires_basilisk
@pytest.mark.basilisk
def test_starter_hohmann_reaches_the_target_altitude(client):
    workspace = client.app.state.workspace.root
    ensure_starter(workspace)
    assert {p.name for p in workspace.glob("*.py")} == {"starter_orbit.py", "starter_hohmann.py"}
    params = {"start_altitude_km": 500, "target_altitude_km": 900, "isp_s": 300, "mass_kg": 800}
    run = client.post("/api/runs", json={"path": "starter_hohmann.py", "params": params}).json()
    data = wait_for_exit(client, run["id"], timeout=120)
    assert data["run"]["status"] == "ok", [e for e in data["events"] if e["t"] == "log"]
    events = client.app.state.manager.get(run["id"]).events
    burns = [e for e in events if e["t"] == "burn"]
    plan = budget("earth", [{"type": "hohmann", "from_altitude_km": 500, "to_altitude_km": 900}],
                  isp_s=300, initial_mass_kg=800)
    assert [b["dv_mps"] for b in burns] == pytest.approx([b["dv_mps"] for b in plan["burns"]], abs=0.05)
    assert [b["mass_kg"] for b in burns] == pytest.approx([b["mass_before_kg"] for b in plan["burns"]], abs=0.05)
    # Achieved altitude, from the recorded states after the second burn (burn times are rounded to 5 s).
    radii = [math.hypot(*r) for e in events if e["t"] == "data"
             for t, r in zip(e["time"], e["fields"]["r_BN_N"], strict=True) if t > burns[1]["time"]]
    altitude = [(r - R_EARTH_M) / 1000 for r in radii]
    assert len(altitude) > 100
    assert min(altitude) == pytest.approx(900, abs=0.5) and max(altitude) == pytest.approx(900, abs=0.5)


@requires_basilisk
@pytest.mark.basilisk
def test_apply_burn_uses_prograde_radial_normal():
    from Basilisk.simulation import spacecraft
    from Basilisk.utilities import SimulationBaseClass, macros

    sim = SimulationBaseClass.SimBaseClass()
    sim.CreateNewProcess("p").addTask(sim.CreateNewTask("t", macros.sec2nano(1.0)))
    sc = spacecraft.Spacecraft()
    sim.AddModelToTask("t", sc)
    sc.hub.r_CN_NInit = [7e6, 0, 0]
    sc.hub.v_CN_NInit = [0, 7500, 0]
    sim.InitializeSimulation()
    assert dash.apply_burn(sc, "x", 0.0, [3.0, 0.0, 4.0]) == pytest.approx(5.0)
    dash.apply_burn(sc, "y", 0.0, [0.0, 2.0, 0.0])
    velocity = np.array(sc.dynManager.getStateObject(sc.hub.nameOfHubVelocity).getState()).flatten()
    assert velocity == pytest.approx([2.0, 7503.0, 4.0])


def test_dry_mass_shortfall_closes_the_budget():
    """Adding the reported shortfall to the propellant on board makes the budget exactly feasible."""
    items = [{"type": "combined", "from_altitude_km": 300, "to_altitude_km": 35786, "plane_change_deg": 28.5}]
    case = {"margin_percent": 5, "isp_s": 320, "dry_mass_kg": 500}
    out = budget("earth", items, available_propellant_kg=500, **case)
    assert out["feasible"] is False
    assert out["final_mass_kg"] == pytest.approx(500)
    exhaust = 9.80665 * 320
    need = 500 * (math.exp(out["total_dv_mps"] / exhaust) - 1)
    assert -out["remaining_propellant_kg"] == pytest.approx(need - 500)
    assert -out["remaining_dv_mps"] == pytest.approx(out["total_dv_mps"] - exhaust * math.log(2))
    closed = budget("earth", items, available_propellant_kg=500 - out["remaining_propellant_kg"], **case)
    assert closed["feasible"] is True
    assert closed["remaining_propellant_kg"] == pytest.approx(0, abs=1e-6)
