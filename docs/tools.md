# Tool reference

All tools return JSON (`structuredContent`) unless noted. Errors are tool results with
`isError: true` and a JSON body `{"code", "message", "hint"?, "details"?}`.

Error codes: `INVALID_ARGUMENT`, `NOT_FOUND`, `CONFLICT`, `LIMIT_EXCEEDED`, `VIZARD_NOT_FOUND`,
`SPEC_INVALID` (with the full `problems` list), `RUN_FAILED` (with the worker's
stderr tail).

Mutating tools accept an optional `expected_version`; if the session has changed
since you read it, the call fails with `CONFLICT` instead of overwriting.

## Discovery (read-only)

| Tool | Arguments | Returns |
|---|---|---|
| `server_info` | `check_basilisk=true` | version, limits, data directory, Basilisk version in the worker interpreter |
| `list_module_types` | – | module types with their input/output ports |
| `describe_module_type` | `module_type` | parameters (kind, unit, default, bounds), ports, recordable variables |
| `list_templates` | – | ready-made scenarios with their Basilisk example and suggested duration |
| `plan_hohmann` | `central_body`, `from_altitude_km`, `to_altitude_km`, `start_time_s`, `dt_s=10` | two-burn transfer between circular orbits: delta-v, transfer time and the `burn_times_s` / `burn_dv_prn_mps` to give an `impulsive_maneuvers` module; runs nothing |
| `delta_v_budget` | `central_body`, `maneuvers`, `margin_percent=0`, `isp_s?`, `initial_mass_kg?` or `dry_mass_kg?`, `available_propellant_kg?` | delta-v and propellant per burn, margin, total, remaining delta-v and `feasible`; runs nothing. Maneuver formats below |

`delta_v_budget` takes 1 to 50 maneuvers, each `{"type": ..., <fields>, "name"?: ...}`:

| `type` | Fields |
|---|---|
| `hohmann` | `from_altitude_km`, `to_altitude_km` |
| `bielliptic` | `from_altitude_km`, `to_altitude_km`, `via_altitude_km` |
| `plane_change` | `altitude_km`, `plane_change_deg` |
| `combined` | `from_altitude_km`, `to_altitude_km`, `plane_change_deg` (split optimally between the burns) |
| `phasing` | `altitude_km`, `phase_angle_deg` (positive: the target is ahead), `revolutions` |
| `deorbit` | `altitude_km`, `perigee_altitude_km` |
| `custom` | `dv_mps` |

## Sessions

| Tool | Arguments | Notes |
|---|---|---|
| `create_session` | `name?`, `template?`, `description?`, `overrides?`, `simulation?` | `overrides = {"<module>": {<params>}}`; returns the spec, validation problems and the template's suggested duration |
| `list_sessions` | – | read-only |
| `get_session` | `session` | full spec, version, runs |
| `close_session` | `session`, `delete_files=false` | **destructive**; keeps files unless `delete_files` |

## Editing

| Tool | Arguments | Example |
|---|---|---|
| `add_module` | `session`, `name`, `module_type`, `params?` | `add_module(sid, "rw", "reaction_wheels", {"attach_to": "sc"})` |
| `set_params` | `session`, `name`, `params` | `set_params(sid, "control", {"K": 7.0, "P": 40.0})` |
| `remove_module` | `session`, `name` | also removes its connections and recorders |
| `connect` | `session`, `source`, `target` | `connect(sid, "rw_torque.motor_torque", "rw.motor_torque")` |
| `disconnect` | `session`, `target` | `disconnect(sid, "att_error.ref")` |
| `add_recorder` | `session`, `name`, `source`, `sample_dt_s` | `add_recorder(sid, "states", "sc.state", 10.0)` |
| `remove_recorder` | `session`, `name` | |
| `set_simulation` | `session`, `dt_s?`, `fsw_dt_s?`, `integrator?`, `reset_fsw_dt?` | integrators: `rk4` (default), `rk2`, `euler`, `rkf45`, `rkf78` |

## Checking (read-only)

| Tool | Arguments | Returns |
|---|---|---|
| `validate_session` | `session`, `duration_s?` | `valid`, `problems[]` (each with a fix hint) |
| `export_script` | `session`, `duration_s`, `vizard=false` | the standalone Basilisk script (also saved in the data directory) |

## Running

| Tool | Arguments | Returns |
|---|---|---|
| `run_simulation` | `session`, `duration_s`, `label?`, `vizard=false` | run record and an overview (initial/final/min/max) of every recorded variable; with `vizard=true` the record has `vizard_file` |
| `list_runs` | `session` | run records |
| `get_run` | `session`, `run_id` | record, variables with units, overview |
| `open_in_vizard` | `session`, `run_id?` | launches Basilisk's Vizard on the run's `vizard.bin` (see [vizard.md](vizard.md)); error `VIZARD_NOT_FOUND` with a download link if Vizard is missing |

## Results (read-only)

`run_id` defaults to the latest completed run. A *series* is `"recorder.variable"`
or `"recorder.variable[i]"` for one component.

| Tool | Arguments | Returns |
|---|---|---|
| `query_results` | `session`, `recorder`, `run_id?`, `variables?`, `max_points=200`, `t_start_s?`, `t_end_s?` | down-sampled time series |
| `analyze_run` | `session`, `analysis` (`orbit`/`attitude`/`actuators`), `recorder?`, `run_id?`, `threshold_deg=1` | physics analysis (see below) |
| `plot_results` | `session`, `series[]` (1–8), `run_ids?` (≤6), `title?`, `time_unit` (`s`/`min`/`h`/`day`) | PNG image + saved path |
| `compare_runs` | `session`, `run_ids[]` (≥2), `series` | finals, peaks, RMS/max differences vs. the first run |
| `export_results` | `session`, `recorder`, `run_id?` | CSV path in the data directory |

### Analyses

* **orbit** — osculating elements over the run (semi-major axis, eccentricity,
  inclination, RAAN, argument of periapsis or, for near-circular orbits, argument of
  latitude), mean RAAN/periapsis rates, periapsis/apoapsis altitude, period, energy
  drift (point mass) and, with J2, the first-order analytic secular rates for
  comparison.
* **attitude** — initial/final/max error, settling time below `threshold_deg`,
  final rate error, error at 10/25/50/75 % of the run.
* **actuators** — wheel speed peaks and fraction of the wheel model's speed limit,
  motor torque peaks and RMS, commanded torque and angular impulse.

## Resources

| URI | Content |
|---|---|
| `basilisk://modules` | full module catalog (JSON) |
| `basilisk://sessions/{session}/spec` | current spec of a session |

## Prompts

| Name | Arguments | Purpose |
|---|---|---|
| `orbit_study` | `orbit`, `duration` | point-mass vs. J2 propagation study |
| `attitude_control_study` | `goal` | reaction-wheel controller tuning study |

See [`modules.md`](modules.md) for every module type, parameter and recordable variable.
