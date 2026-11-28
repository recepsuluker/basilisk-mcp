"""Atmospheric drag module: validation, generated code, and physics against the analytic decay rate."""

import asyncio
import math

import pytest

from basilisk_mcp import spec as S
from basilisk_mcp.codegen import generate_script
from basilisk_mcp.errors import ValidationError
from basilisk_mcp.manager import Manager
from basilisk_mcp.registry import ATMOSPHERE_TABLE, atmosphere_of, get_module_type
from basilisk_mcp.results import analyze_orbit

from .conftest import requires_basilisk


def drag_spec(settings, **drag_params):
    spec = S.new_spec()
    S.add_module(spec, "earth", "gravity", {"central_body": "earth", "attach_to": ["sc"]}, settings)
    S.add_module(spec, "sc", "spacecraft", {"orbit": {"altitude_km": 400, "inclination_deg": 51.6}}, settings)
    S.add_module(spec, "drag", "atmospheric_drag", {"attach_to": "sc", **drag_params}, settings)
    S.add_recorder(spec, "states", "sc.state", 60.0, settings)
    return spec


# ---- validation (no Basilisk needed) ---------------------------------------------------


def test_table_rows_are_physical():
    altitudes = sorted(ATMOSPHERE_TABLE)
    densities = [ATMOSPHERE_TABLE[h][0] for h in altitudes]
    scale_heights = [ATMOSPHERE_TABLE[h][1] for h in altitudes]
    assert densities == sorted(densities, reverse=True)  # density falls with altitude
    # Scale height grows with altitude overall. The published table has one small dip (300 km: 53.628,
    # 350 km: 53.298); the values are kept exactly as published.
    assert scale_heights[-1] == max(scale_heights)
    assert all(b >= a - 0.5 for a, b in zip(scale_heights, scale_heights[1:], strict=False))


def test_default_uses_the_400_km_row():
    mtype = get_module_type("atmospheric_drag")
    p = mtype.normalize_params({"attach_to": "sc"})
    assert atmosphere_of(p) == (400.0, 3.725e-12, 58.515)


def test_unknown_table_row_is_rejected():
    mtype = get_module_type("atmospheric_drag")
    with pytest.raises(ValidationError, match="not a table row"):
        mtype.normalize_params({"attach_to": "sc", "table_altitude_km": 420})


def test_custom_atmosphere_needs_all_three_values():
    mtype = get_module_type("atmospheric_drag")
    with pytest.raises(ValidationError, match="custom atmosphere needs"):
        mtype.normalize_params({"attach_to": "sc", "table_altitude_km": None, "reference_altitude_km": 420.0})
    p = mtype.normalize_params({"attach_to": "sc", "table_altitude_km": None, "reference_altitude_km": 420.0,
                                "reference_density_kgm3": 2.5e-12, "scale_height_km": 60.0})
    assert atmosphere_of(p) == (420.0, 2.5e-12, 60.0)


def test_table_and_custom_atmosphere_cannot_be_mixed():
    mtype = get_module_type("atmospheric_drag")
    with pytest.raises(ValidationError, match="not both"):
        mtype.normalize_params({"attach_to": "sc", "scale_height_km": 60.0})


def test_extreme_altitude_to_scale_height_ratio_is_rejected():
    mtype = get_module_type("atmospheric_drag")
    with pytest.raises(ValidationError, match="too large"):
        mtype.normalize_params({"attach_to": "sc", "table_altitude_km": None, "reference_altitude_km": 2000.0,
                                "reference_density_kgm3": 1e-12, "scale_height_km": 1.0})


@pytest.mark.parametrize("bad", [{"drag_coefficient": 0.0}, {"area_m2": -1.0}, {"area_m2": float("nan")}])
def test_invalid_numbers_are_rejected(bad):
    with pytest.raises(ValidationError):
        get_module_type("atmospheric_drag").normalize_params({"attach_to": "sc", **bad})


def test_drag_needs_earth_gravity(settings):
    spec = S.new_spec()
    S.add_module(spec, "moon", "gravity", {"central_body": "moon", "attach_to": ["sc"]}, settings)
    S.add_module(spec, "sc", "spacecraft", {"orbit": {"altitude_km": 100}}, settings)
    S.add_module(spec, "drag", "atmospheric_drag", {"attach_to": "sc"}, settings)
    S.add_recorder(spec, "states", "sc.state", 60.0, settings)
    problems = S.validate_spec(spec, settings, 600.0)
    assert any("Earth only" in p for p in problems)


def test_drag_without_gravity_is_reported(settings):
    spec = S.new_spec()
    S.add_module(spec, "sc", "spacecraft", {"position_m": [7e6, 0, 0], "velocity_mps": [0, 7500, 0]}, settings)
    S.add_module(spec, "drag", "atmospheric_drag", {"attach_to": "sc"}, settings)
    S.add_recorder(spec, "states", "sc.state", 60.0, settings)
    assert any("needs a 'gravity' module" in p for p in S.validate_spec(spec, settings, 600.0))


def test_two_drag_modules_on_one_spacecraft_are_reported(settings):
    spec = drag_spec(settings)
    S.add_module(spec, "drag2", "atmospheric_drag", {"attach_to": "sc"}, settings)
    assert any("several atmospheric_drag" in p for p in S.validate_spec(spec, settings, 600.0))


def test_valid_drag_spec_has_no_problems(settings):
    assert S.validate_spec(drag_spec(settings), settings, 3600.0) == []


# ---- generated code --------------------------------------------------------------------


def test_generated_script_wires_atmosphere_and_effector(settings):
    source = generate_script(drag_spec(settings, area_m2=10.0), 3600.0)
    compile(source, "<generated>", "exec")
    assert "exponentialAtmosphere.ExponentialAtmosphere()" in source
    assert "dragDynamicEffector.DragDynamicEffector()" in source
    assert "m_drag.coreParams.projectedArea = 10.0" in source
    assert "m_drag.atmoDensInMsg.subscribeTo(m_drag_atmo.envOutMsgs[0])" in source
    assert "m_drag_atmo.addSpacecraftToModel(m_sc.scStateOutMsg)" in source


def test_drag_added_before_gravity_still_generates_valid_order(settings):
    spec = S.new_spec()
    S.add_module(spec, "sc", "spacecraft", {"orbit": {"altitude_km": 400}}, settings)
    S.add_module(spec, "drag", "atmospheric_drag", {"attach_to": "sc"}, settings)
    S.add_module(spec, "earth", "gravity", {"central_body": "earth", "attach_to": ["sc"]}, settings)
    S.add_recorder(spec, "states", "sc.state", 60.0, settings)
    source = generate_script(spec, 600.0)
    assert source.index("m_earth_body = ") < source.index("m_drag_atmo.planetRadius")


def test_density_recorder_reads_from_the_atmosphere_model(settings):
    spec = drag_spec(settings)
    S.add_recorder(spec, "rho", "drag.density", 60.0, settings)
    source = generate_script(spec, 600.0)
    assert "rec_rho = m_drag_atmo.envOutMsgs[0].recorder(" in source


# ---- physics (needs Basilisk) -----------------------------------------------------------


def run_decay(settings, duration_s, **drag_params):
    manager = Manager(settings)
    session = manager.create_session(template="basic_orbit")
    for name in list(session.spec["recorders"]):
        manager.mutate(session.id, None, lambda sp, n=name: S.remove_recorder(sp, n))
    manager.mutate(session.id, None, lambda sp: S.set_params(
        sp, "sc", {"orbit": {"altitude_km": 400, "inclination_deg": 51.6}, "mass_kg": 750.0}))
    manager.mutate(session.id, None, lambda sp: S.add_module(
        sp, "drag", "atmospheric_drag", {"attach_to": "sc", "area_m2": 10.0, **drag_params}, settings))
    manager.mutate(session.id, None, lambda sp: S.add_recorder(sp, "states", "sc.state", 60.0, settings))
    manager.mutate(session.id, None, lambda sp: S.add_recorder(sp, "rho", "drag.density", 60.0, settings))
    record = asyncio.run(manager.run(session.id, duration_s))
    assert record["status"] == "completed"
    return session, manager.run_data(session.id, record["run_id"])[2]


@requires_basilisk
@pytest.mark.basilisk
def test_density_at_reference_altitude_matches_the_table(settings):
    _, data = run_decay(settings, 600.0)
    rho = data.get("rho", "neutralDensity")[:, 0]
    assert rho[0] == pytest.approx(3.725e-12, rel=1e-6)
    assert data.get("states", "altitude_km")[0, 0] == pytest.approx(400.0, abs=1e-3)


@requires_basilisk
@pytest.mark.basilisk
def test_decay_rate_matches_circular_orbit_theory(settings):
    session, data = run_decay(settings, 86400.0)
    drag = analyze_orbit(data, "states", session.spec)["drag"]
    assert drag["mean_decay_rate_km_per_day"] > 0.0
    # da/dt = -rho (Cd A / m) sqrt(mu a); density rises as the orbit decays, so allow 2 %.
    assert drag["mean_decay_rate_km_per_day"] == pytest.approx(drag["analytic_decay_rate_km_per_day"], rel=0.02)


@requires_basilisk
@pytest.mark.basilisk
def test_altitude_falls_and_density_rises(settings):
    _, data = run_decay(settings, 86400.0)
    altitude = data.get("states", "altitude_km")[:, 0]
    rho = data.get("rho", "neutralDensity")[:, 0]
    assert altitude[-1] < altitude[0]
    assert rho[-1] > rho[0]
    # The density the model reports is the exponential law at the recorded altitude.
    expected = 3.725e-12 * math.exp(-(altitude[-1] - 400.0) / 58.515)
    assert rho[-1] == pytest.approx(expected, rel=0.01)


@requires_basilisk
@pytest.mark.basilisk
def test_doubling_the_area_doubles_the_decay_rate(settings):
    s1, d1 = run_decay(settings, 43200.0, area_m2=10.0)
    s2, d2 = run_decay(settings, 43200.0, area_m2=20.0)
    r1 = analyze_orbit(d1, "states", s1.spec)["drag"]["mean_decay_rate_km_per_day"]
    r2 = analyze_orbit(d2, "states", s2.spec)["drag"]["mean_decay_rate_km_per_day"]
    assert r2 / r1 == pytest.approx(2.0, rel=0.02)
