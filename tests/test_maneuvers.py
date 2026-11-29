"""Impulsive maneuvers and the Hohmann planner: validation, generated code, MCP tool and physics."""

import asyncio
import math

import pytest
from mcp import Client

from basilisk_mcp import spec as S
from basilisk_mcp.codegen import generate_script
from basilisk_mcp.errors import ValidationError
from basilisk_mcp.manager import Manager
from basilisk_mcp.maneuvers import hohmann, maneuver_summary
from basilisk_mcp.registry import BODY_MU_M3PS2, get_module_type
from basilisk_mcp.results import analyze_orbit
from basilisk_mcp.server import create_server

from .conftest import requires_basilisk

MU = BODY_MU_M3PS2["earth"]
R_EARTH_M = 6378136.6


def burn_spec(settings, times, burns, dt_s=10.0):
    spec = S.new_spec()
    S.add_module(spec, "earth", "gravity", {"central_body": "earth", "attach_to": ["sc"]}, settings)
    S.add_module(spec, "sc", "spacecraft", {"orbit": {"altitude_km": 400, "inclination_deg": 28.5}}, settings)
    S.add_module(spec, "burns", "impulsive_maneuvers",
                 {"attach_to": "sc", "burn_times_s": times, "burn_dv_prn_mps": burns}, settings)
    S.add_recorder(spec, "states", "sc.state", dt_s, settings)
    S.set_simulation(spec, dt_s=dt_s)
    return spec


# ---- Hohmann planner (pure math) -------------------------------------------------------


def test_hohmann_burns_follow_vis_viva():
    plan = hohmann("earth", 400.0, 800.0, 100.0, 1.0)
    r1, r2 = R_EARTH_M + 400e3, R_EARTH_M + 800e3
    a = 0.5 * (r1 + r2)
    v_peri = math.sqrt(MU * (2.0 / r1 - 1.0 / a))
    v_apo = math.sqrt(MU * (2.0 / r2 - 1.0 / a))
    assert plan["burn_1_dv_mps"] == pytest.approx(v_peri - math.sqrt(MU / r1), rel=1e-12)
    assert plan["burn_2_dv_mps"] == pytest.approx(math.sqrt(MU / r2) - v_apo, rel=1e-12)
    assert plan["transfer_time_s"] == pytest.approx(math.pi * math.sqrt(a ** 3 / MU), rel=1e-12)
    assert plan["total_dv_mps"] == pytest.approx(plan["burn_1_dv_mps"] + plan["burn_2_dv_mps"])


def test_hohmann_lowering_has_negative_burns_and_same_total():
    up = hohmann("earth", 400.0, 800.0, 100.0, 1.0)
    down = hohmann("earth", 800.0, 400.0, 100.0, 1.0)
    assert down["burn_1_dv_mps"] < 0 and down["burn_2_dv_mps"] < 0
    assert down["total_dv_mps"] == pytest.approx(up["total_dv_mps"], rel=1e-9)


def test_hohmann_burn_times_sit_on_the_time_grid():
    plan = hohmann("earth", 400.0, 800.0, 103.0, 10.0)
    first, second = plan["burn_times_s"]
    assert first % 10.0 == 0.0 and second % 10.0 == 0.0
    assert abs(plan["second_burn_time_rounding_s"]) <= 5.0


@pytest.mark.parametrize("kwargs", [
    {"central_body": "pluto"},
    {"from_altitude_km": 400.0, "to_altitude_km": 400.0},
    {"from_altitude_km": -1.0},
    {"start_time_s": 0.0},
    {"dt_s": float("nan")},
])
def test_hohmann_rejects_bad_input(kwargs):
    args = {"central_body": "earth", "from_altitude_km": 400.0, "to_altitude_km": 800.0, "start_time_s": 100.0,
            "dt_s": 10.0, **kwargs}
    with pytest.raises(ValidationError):
        hohmann(**args)


# ---- validation ------------------------------------------------------------------------


def test_burn_arrays_must_match():
    mtype = get_module_type("impulsive_maneuvers")
    with pytest.raises(ValidationError, match="one \\[prograde, radial, normal\\]|burn_dv_prn_mps has"):
        mtype.normalize_params({"attach_to": "sc", "burn_times_s": [10.0, 20.0], "burn_dv_prn_mps": [[1, 0, 0]]})


def test_burn_times_must_increase_and_be_positive():
    mtype = get_module_type("impulsive_maneuvers")
    with pytest.raises(ValidationError, match="strictly increasing"):
        mtype.normalize_params({"attach_to": "sc", "burn_times_s": [20.0, 10.0],
                                "burn_dv_prn_mps": [[1, 0, 0], [1, 0, 0]]})
    with pytest.raises(ValidationError):
        mtype.normalize_params({"attach_to": "sc", "burn_times_s": [0.0], "burn_dv_prn_mps": [[1, 0, 0]]})


def test_zero_and_oversized_burns_are_rejected():
    mtype = get_module_type("impulsive_maneuvers")
    with pytest.raises(ValidationError):
        mtype.normalize_params({"attach_to": "sc", "burn_times_s": [10.0], "burn_dv_prn_mps": [[0, 0, 0]]})
    with pytest.raises(ValidationError):
        mtype.normalize_params({"attach_to": "sc", "burn_times_s": [10.0], "burn_dv_prn_mps": [[2e4, 0, 0]]})


def test_burn_must_sit_on_the_time_grid(settings):
    spec = burn_spec(settings, [105.0], [[10, 0, 0]])
    assert any("not a multiple of the dynamics step" in p for p in S.validate_spec(spec, settings, 600.0))


def test_burn_must_be_inside_the_run(settings):
    spec = burn_spec(settings, [500.0], [[10, 0, 0]])
    assert any("not before the end of the run" in p for p in S.validate_spec(spec, settings, 300.0))
    assert S.validate_spec(spec, settings, 900.0) == []


def test_two_maneuver_modules_on_one_spacecraft_are_reported(settings):
    spec = burn_spec(settings, [100.0], [[10, 0, 0]])
    S.add_module(spec, "burns2", "impulsive_maneuvers",
                 {"attach_to": "sc", "burn_times_s": [200.0], "burn_dv_prn_mps": [[5, 0, 0]]}, settings)
    assert any("several impulsive_maneuvers" in p for p in S.validate_spec(spec, settings, 600.0))


# ---- generated code --------------------------------------------------------------------


def test_generated_script_runs_segments_and_applies_burns(settings):
    source = generate_script(burn_spec(settings, [100.0, 300.0], [[10, 0, 0], [0, 0, -2.5]]), 600.0)
    compile(source, "<generated>", "exec")
    assert "from Basilisk.utilities import SimulationBaseClass, macros, orbitalMotion, simIncludeGravBody, simHelpers" \
        in source
    assert "m_sc.dynManager.getStateObject(m_sc.hub.nameOfHubVelocity)" in source
    assert '(100.0, "sc", m_sc_pos_state, m_sc_vel_state, [10.0, 0.0, 0.0])' in source
    assert '(300.0, "sc", m_sc_pos_state, m_sc_vel_state, [0.0, 0.0, -2.5])' in source
    assert "vel_state.setState(v + dv)" in source
    assert '"maneuvers": maneuver_log' in source


def test_script_without_maneuvers_is_unchanged(settings):
    spec = burn_spec(settings, [], [])
    source = generate_script(spec, 600.0)
    assert "burn_schedule" not in source and "simHelpers" not in source


# ---- summary helper --------------------------------------------------------------------


def test_propellant_estimate_uses_the_rocket_equation():
    summary = {"maneuvers": [{"spacecraft": "sc", "dv_mps": 100.0}, {"spacecraft": "sc", "dv_mps": 50.0},
                             {"spacecraft": "other", "dv_mps": 999.0}]}
    out = maneuver_summary(summary, "sc", {"isp_s": 300.0}, 1000.0)
    assert out["burn_count"] == 2 and out["total_dv_mps"] == 150.0
    expected = 1000.0 * (1.0 - math.exp(-150.0 / (9.80665 * 300.0)))
    assert out["propellant_estimate"]["propellant_kg"] == pytest.approx(expected, rel=1e-12)
    assert "propellant_estimate" not in maneuver_summary(summary, "sc", {"isp_s": None}, 1000.0)


# ---- MCP tool ---------------------------------------------------------------------------


async def test_plan_hohmann_tool_returns_module_params(settings):
    async with Client(create_server(settings)) as client:
        tools = {t.name: t for t in (await client.list_tools()).tools}
        assert tools["plan_hohmann"].annotations.read_only_hint is True
        result = await client.call_tool("plan_hohmann", {"central_body": "earth", "from_altitude_km": 400,
                                                         "to_altitude_km": 800, "start_time_s": 100})
        assert not result.is_error, result.content[0].text
        params = result.structured_content["impulsive_maneuvers_params"]
        assert len(params["burn_times_s"]) == 2 and len(params["burn_dv_prn_mps"]) == 2


# ---- physics (needs Basilisk) -----------------------------------------------------------


def run_burns(settings, times, burns, duration_s, dt_s=1.0, isp_s=None):
    manager = Manager(settings)
    session = manager.create_session(template="basic_orbit")
    for name in list(session.spec["recorders"]):
        manager.mutate(session.id, None, lambda sp, n=name: S.remove_recorder(sp, n))
    manager.mutate(session.id, None, lambda sp: S.set_params(
        sp, "sc", {"orbit": {"altitude_km": 400, "inclination_deg": 28.5}, "mass_kg": 750.0}))
    manager.mutate(session.id, None, lambda sp: S.set_simulation(sp, dt_s=dt_s))
    manager.mutate(session.id, None, lambda sp: S.add_module(
        sp, "burns", "impulsive_maneuvers",
        {"attach_to": "sc", "burn_times_s": times, "burn_dv_prn_mps": burns, "isp_s": isp_s}, settings))
    manager.mutate(session.id, None, lambda sp: S.add_recorder(sp, "states", "sc.state", 10.0, settings))
    record = asyncio.run(manager.run(session.id, duration_s))
    assert record["status"] == "completed"
    return session, manager.run_data(session.id, record["run_id"])[2]


@requires_basilisk
@pytest.mark.basilisk
def test_hohmann_transfer_reaches_the_target_circular_orbit(settings):
    plan = hohmann("earth", 400.0, 800.0, 100.0, 1.0)
    session, data = run_burns(settings, plan["burn_times_s"], plan["impulsive_maneuvers_params"]["burn_dv_prn_mps"],
                              plan["burn_times_s"][1] + 600.0, isp_s=220.0)
    out = analyze_orbit(data, "states", session.spec)
    elements = out["elements"]
    assert elements["semi_major_axis_km"]["final"] == pytest.approx(plan["to_radius_km"], abs=0.01)
    assert elements["eccentricity"]["final"] < 1e-4
    assert elements["inclination_deg"]["change"] == pytest.approx(0.0, abs=1e-6)
    # The transfer ellipse is visited in between.
    assert elements["eccentricity"]["max"] == pytest.approx(plan["transfer_orbit"]["eccentricity"], rel=0.05)
    assert out["maneuvers"]["total_dv_mps"] == pytest.approx(plan["total_dv_mps"], rel=1e-9)
    assert out["maneuvers"]["propellant_estimate"]["propellant_kg"] > 0


@requires_basilisk
@pytest.mark.basilisk
def test_single_prograde_burn_matches_vis_viva(settings):
    dv = 50.0
    session, data = run_burns(settings, [200.0], [[dv, 0.0, 0.0]], 1200.0)
    burn = analyze_orbit(data, "states", session.spec)["maneuvers"]["burns"][0]
    r = R_EARTH_M + 400e3
    v_after = burn["speed_after_mps"]
    assert v_after - burn["speed_before_mps"] == pytest.approx(dv, rel=1e-9)
    a_expected = 1.0 / (2.0 / r - v_after ** 2 / MU)
    a_final = analyze_orbit(data, "states", session.spec)["elements"]["semi_major_axis_km"]["final"]
    assert a_final * 1000.0 == pytest.approx(a_expected, rel=1e-6)


@requires_basilisk
@pytest.mark.basilisk
def test_normal_burn_changes_inclination_not_energy(settings):
    session, data = run_burns(settings, [200.0], [[0.0, 0.0, 100.0]], 1200.0)
    out = analyze_orbit(data, "states", session.spec)
    assert out["elements"]["inclination_deg"]["change"] != pytest.approx(0.0, abs=1e-3)
    burn = out["maneuvers"]["burns"][0]
    # A pure normal burn adds speed only at second order: |v| grows by about dv^2 / (2 v).
    assert burn["speed_after_mps"] - burn["speed_before_mps"] == pytest.approx(
        100.0 ** 2 / (2.0 * burn["speed_before_mps"]), rel=0.05)


def test_empty_maneuver_module_leaves_a_single_simulation_segment(settings):
    """A maneuver module without burns must not change how the run is executed."""
    source = generate_script(burn_spec(settings, [], []), 600.0)
    assert source.count("sim.ExecuteSimulation()") == 1
    assert "maneuver_log" not in source
