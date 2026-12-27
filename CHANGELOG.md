# Changelog

## 0.7.0 — unreleased

- **Delta-V budgets**: new tool `delta_v_budget` and a Delta-V panel in the dashboard. Hohmann, bi-elliptic, plane
  change, combined (optimal split), phasing, deorbit and custom burns; margin, propellant from the rocket equation and
  a feasibility check. Verified against textbook transfers.
- `basilisk_mcp.dash`: `apply_burn` performs a burn on the simulated spacecraft, `burn` reports one; both appear in the
  Delta-V panel, on the timeline and in Orbit Review. New starter `starter_hohmann.py`.
- **Orbit Review**: a local browser viewer (`basilisk-mcp orbit-review`) with a 3-D Earth, ground track, station
  passes, eclipses, coverage, constellations, SGP4 catalogs and run comparison, plus an optional read-only MCP server.
- `dash.environment(epoch_utc)` gives a run the date needed for its ground track, station passes and eclipses.
- *Open in Vizard* prefers a Vizard built with the Mission View panels, if there is one in `~/VizardMissionView`
  ([vizard-mission-view](https://github.com/recepsuluker/vizard-mission-view)).
- README: how the parts fit together, Mission View, pictures and video.
- Links from the README on PyPI to files in the repository are rewritten to GitHub.
- Every dashboard run with a Basilisk spacecraft is recorded for Vizard, so *Open in Vizard* also works for scripts
  that never enable it. Results are unchanged.
- `basilisk-mcp orbit-review` opens the newest recording; `--demo` shows the synthetic fleet. The dashboard finds
  Basilisk in `~/basilisk/.venv` by itself.
- CI runs the Orbit Review numerical, server and browser tests.
- Fix: *Open in Vizard* could pick the script instead of the recording when a script uses `saveFile=__file__`.
- Fix: Pause and Stop retry on Windows when the script is reading the control file.

## 0.6.0 — 2026-12-13

- `basilisk-mcp dashboard`: a local web dashboard to edit and run Basilisk scripts with a
  console, matplotlib figures, live plots, a timeline, a parameter panel and run history.
  Panels can be maximized and hidden.
- `basilisk_mcp.dash`: optional helpers (`param`, `watch`, `run`, `event`, `on_change`,
  `vizard`) that connect a script to the dashboard and are inert outside it.
- The dashboard can copy or download Basilisk's official example scenarios into the
  workspace and runs them unmodified. Scripts that call `enableUnityVisualization`
  without `saveFile` get a Vizard file recorded for *Open in Vizard*.
- README and docs: dashboard guide and screenshots; installation through pipx or pip.

## 0.5.0 — 2026-11-29

* New module `atmospheric_drag`: Basilisk's ExponentialAtmosphere plus DragDynamicEffector (cannonball drag, Earth).
  Density comes from Vallado's exponential model (rows for 200–1000 km, as tabulated in arXiv:1610.02156) or from a
  custom reference altitude, density and scale height. The density seen by the spacecraft is recordable
  (`drag.density`).
* New module `impulsive_maneuvers`: delta-v burns at fixed times in [prograde, radial, normal] components, applied
  between simulation segments as in Basilisk's `scenarioOrbitManeuver`; optional rocket-equation propellant estimate.
* New tool `plan_hohmann`: delta-v, transfer time and ready-to-use burn parameters.
* New templates `hohmann_transfer` (400 → 800 km, about 217 m/s) and `drag_decay` (400 km, about 0.5 km/day).
* Orbit analysis reports a `drag` section (simulated vs. circular-orbit decay rate) and a `maneuvers` section (burns,
  total delta-v, propellant). New derived variable `altitude_km`. The one-click summary prints both.
* Validation against theory: Hohmann final orbit radius within 1 mm of the target (e = 1e-5); drag decay within 0.5 %
  of da/dt = -rho (Cd A/m) sqrt(mu a).
* Fix: bounds (`minimum`/`maximum`) of list-of-vector parameters were not enforced.
* Fix: an empty maneuver module no longer changes how a run is executed.

## 0.4.0 — 2026-11-20

* `basilisk-mcp install-claude`: adds the server to Claude Desktop's configuration (Windows, including the
  Microsoft Store layout, macOS and Linux), keeps other servers and settings, writes a backup and BOM-free
  UTF-8; `--vizard-auto-open`, `--dry-run`, `--config-file`.
* README rewritten for end users with a hero image, a 5-minute setup and troubleshooting.
* New images generated from real runs (`docs/images/hero.png`, `j2_orbit_planes.png`, `attitude_gains.png`,
  social cards) and the scripts that make them (`tools/visuals/`).

## 0.3.0 — 2026-11-20

* `basilisk-mcp run <template|session>`: one-click scenario runs with a console summary (attitude error and
  settling time, orbit period/altitude/RAAN rate, peak wheel speed) and Vizard opening; `--duration`,
  `--no-vizard`, `--no-open`, `--pause`. Template runs reuse one session per template; session runs execute a
  fresh copy so sessions held by Claude's server are never modified from outside.
* Run ids skip run folders that already exist on disk, so the CLI and a running server cannot overwrite each
  other's results.
* docs/one-click.md with a Windows script that creates desktop shortcuts.

## 0.2.1 — 2026-11-20

* **Breaking (tool arguments):** the session argument of every tool is now named `session` instead of
  `session_id`, and results report `"session"`. Claude Desktop's local MCP bridge treats `session_id` as a
  reserved name and drops it, which made every session tool fail there. A test now forbids `session_id` as a
  tool parameter.

## 0.2.0 — 2026-11-19

* Vizard 3-D visualization: `run_simulation(..., vizard=true)` records `vizard.bin` (spacecraft, planet,
  body axes, reaction wheels); `open_in_vizard` tool, `basilisk-mcp vizard` command for a one-click desktop
  shortcut, Vizard auto-detection, optional `vizard_auto_open`, `max_vizard_frames`.
* `export_script(..., vizard=true)`.
* `doctor` reports whether Vizard was found.

## 0.1.0 — 2026-11-19

First public release.

* MCP server for Basilisk with 26 tools, 2 prompts and 2 resources, over stdio or local HTTP.
* Module catalog: spacecraft, gravity (point mass, J2 for Earth and Mars), external force/torque, simple
  navigation, reaction wheels (Honeywell HR12/14/16), inertial and Hill-frame pointing, attitude tracking
  error, MRP feedback, RW motor torque mapping.
* Templates mirroring Basilisk's `scenarioBasicOrbit`, `scenarioAttitudeFeedback` and
  `scenarioAttitudeFeedbackRW`, plus a nadir-pointing scenario.
* Code generation to standalone Basilisk scripts, run in isolated, resource-limited workers.
* Results: down-sampled queries, derived variables, orbit/attitude/actuator analyses, run comparison,
  PNG plots, CSV export.
* Tests reproducing the official Basilisk examples, J2 secular-rate checks and security tests.
