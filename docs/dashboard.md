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
interpreter; the dashboard itself keeps running where it is and only your scripts use it:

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
| Runs | Earlier runs; click one to see its output again. |

Every panel has a maximize button and a hide button; the *Layout* menu brings panels
back and offers presets. `Esc` leaves the maximized view.

## Unmodified scripts

A script that knows nothing about the dashboard runs as it would with `python script.py`
from its own folder. `plt.show()` does not open windows; the figures are saved and shown
in the *Figures* tab. *Stop* terminates the process. If the script calls
`vizSupport.enableUnityVisualization` without `saveFile` (as most official examples do),
a Vizard file is recorded in the run folder, so *Open in Vizard* works after the run.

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
| `vizard(sim, task, spacecraft)` | Records a Vizard file so *Open in Vizard* works for the run. |

Outside the dashboard these helpers do nothing special: `param` returns the default and
`run` executes the whole simulation, so the same script still works from a terminal.

Parameters without an `on_change` handler take effect the next time the script starts
(*Restart with these values*).

![The visualization layout with four live plots](images/dashboard-plots.png)

## Security

The dashboard runs your scripts with your privileges, like a terminal. It listens on
`127.0.0.1` only, every request needs the random token from the start-up URL, and
requests with an unexpected `Host` header are refused. `--host 0.0.0.0` makes it
reachable from other machines: anyone who has the token can then run code on the
computer, so use that only on a trusted network or through an SSH tunnel.

Runs are stored in `<data_dir>/dashboard/runs/`.
