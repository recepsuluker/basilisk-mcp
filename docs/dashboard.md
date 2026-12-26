# Dashboard

`basilisk-mcp dashboard` opens a local web page where you edit a Basilisk script, run
it, and watch its output: console, matplotlib figures, live plots, a timeline and a
parameter panel. It works with any Basilisk Python script, including the official
example scenarios, and needs no Claude account.

```
basilisk-mcp dashboard                # workspace: ~/basilisk-workspace
basilisk-mcp dashboard path/to/folder # use your own project folder
```

The command prints a URL that contains an access token and opens it in the browser.

![The dashboard after running an orbit script](images/dashboard.png)

If Basilisk is installed in a different Python environment than basilisk-mcp, name that
interpreter; the dashboard itself keeps running where it is and only your scripts use it.
A source build in `~/basilisk/.venv` is found without this option:

```
basilisk-mcp --python path/to/python dashboard
```

## What is on the page

| Panel | What it does |
|---|---|
| Project files | Files of the workspace folder. *Get Basilisk examples* copies the official example scenarios into `basilisk-examples/` (from a local Basilisk checkout if there is one, otherwise from GitHub). |
| Code editor | Edit and save (`Ctrl+S`). `Ctrl+Enter` runs the open script. C/C++ sources can be edited; only Python scripts are run. |
| Console / Figures / Events | Script output, every matplotlib figure the script shows, and timeline events. |
| Timeline | Simulated time and the events the script marks. |
| Plots | Messages the script watches, updated live while the simulation runs, with CSV export. For scripts without live data, the matplotlib figures are shown here too; click one to enlarge it. |
| Parameters | Values the script declares with `param(...)`. |
| Delta-V | A budget planner (transfers, plane changes, phasing, deorbit, margin, propellant) and, under *Executed*, the burns of the selected run. |
| Runs | Earlier runs; click one to see its output again. |

Every panel has a maximize button and a hide button; the *Layout* menu brings panels
back and offers presets. `Esc` leaves the maximized view.

## Unmodified scripts

A script that knows nothing about the dashboard runs as it would with `python script.py`
from its own folder. `plt.show()` does not open windows; the figures are saved and shown
in the *Figures* tab. *Stop* terminates the process.

Every simulation with a Basilisk `Spacecraft` is recorded for Vizard in the run folder, so
*Open in Vizard* works after the run even if the script never mentions Vizard. The recorder
runs after the script's own modules and does not change the results. Long runs get fewer
frames (about 10,000), and at most five simulations are recorded per script. Scripts that
set `saveFile` or stream live to Vizard keep their own settings. To turn it off, set the
environment variable `BSK_DASH_VIZARD=0` before starting the dashboard.

![An official Basilisk example run unmodified](images/dashboard-example.png)

## Connecting a script to the dashboard

```python
from basilisk_mcp.dash import event, param, run, watch

dt = param("dt_s", 10.0, min=0.1, max=60)            # appears in the Parameters panel
...
rec = watch(sim, "dynTask", sc.scStateOutMsg, ["r_BN_N", "v_BN_N"], label="spacecraft")
sim.InitializeSimulation()
event("TLI burn", 1200.0)                             # marker on the timeline
run(sim, 6000.0)                                      # instead of ConfigureStopTime + ExecuteSimulation
```

| Helper | Purpose |
|---|---|
| `param(name, default, min=, max=, step=, description=, on_change=)` | Tunable value. Returns the panel's value, else the default. |
| `on_change(name)` | Decorator: called with the new value when the parameter changes during a run. Such parameters are marked *live*. |
| `watch(sim, task, message, fields, label=, sample_s=)` | Creates a recorder, adds it to the task, streams the fields to the live plots, and returns the recorder. |
| `run(sim, stop_time_s, start_time_s=0, chunks=200)` | Advances the simulation in chunks; between chunks plots update and Pause, Resume, Stop and live parameter changes are handled. Returns `False` after Stop. |
| `event(name, time_s)` | Marks a moment on the timeline. |
| `environment(epoch_utc)` | States the UTC date of simulation time 0, for example `"2026-12-25T02:00:00Z"`. Orbit Review computes Earth rotation and the Sun direction from it. |
| `apply_burn(sc, name, time_s, dv_prn_mps, isp_s=, mass_kg=)` | Changes the spacecraft's velocity between two `run` calls by [prograde, radial, normal] m/s and reports the burn. Returns the delta-v. |
| `burn(name, time_s, dv_mps, dv_prn_mps=, isp_s=, mass_kg=)` | Only reports a burn the script performs itself. |
| `vizard(sim, task, spacecraft)` | Records a Vizard file with your own options (reaction wheels, thrusters, ...); a plain recording is made without it. |

Outside the dashboard these helpers do nothing special: `param` returns the default and
`run` executes the whole simulation, so the same script still works from a terminal.

Parameters without an `on_change` handler take effect the next time the script starts
(*Restart with these values*).

![The visualization layout with four live plots](images/dashboard-plots.png)

## Delta-V

![The Delta-V planner with a transfer to geostationary orbit](images/delta-v.png)

Add maneuvers, enter mass, specific impulse and margin, and press *Calculate*. The propellant is computed burn by burn
with the rocket equation; with the propellant on board given, the panel says whether it is enough and what is left.
Claude uses the same calculation through the `delta_v_budget` tool.

The budget assumes impulsive burns, circular start and target orbits, and two-body motion around a spherical body.
Finite-burn, gravity and drag losses are not included; cover them with the margin.

*Executed* lists the burns of the selected run, with propellant when the script gives `isp_s` and `mass_kg`.
`apply_burn` changes the velocity, not the simulated mass, and the time must be a multiple of the integration step.
If several spacecraft burn in one run, the totals add them up.

## Open in Orbit Review

![Ground track, coverage and station passes of a dashboard run](images/orbit-review-ground.png)

After a run, *Open in Orbit Review* shows it on a 3-D Earth. The script must watch `r_BN_N` (and `v_BN_N`) of an
Earth-orbiting spacecraft or record a Vizard file. Call `environment(epoch_utc)` to fill in the ground track, station
passes and eclipses. These come from sidereal time and an analytic Sun position, not from recorded data, and are
labeled *Computed*. Precession is neglected: if the simulation uses J2000 axes, the ground track is off by up to
about 0.5° in 2026. Entry, exit and pass times are those of the nearest recorded sample.

The button works on the computer that runs the dashboard. See the [Orbit Review guide](orbit-review.md).

## Security

The dashboard runs your scripts with your privileges, like a terminal. It listens on
`127.0.0.1` only, every request needs the random token from the start-up URL, and
requests with an unexpected `Host` header are refused. `--host 0.0.0.0` makes it
reachable from other machines: anyone who has the token can then run code on the
computer, so use that only on a trusted network or through an SSH tunnel.

Runs are stored in `<data_dir>/dashboard/runs/`.
