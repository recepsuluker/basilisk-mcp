<p align="center">
  <img src="docs/images/hero.png" alt="basilisk-mcp: talk to Basilisk from Claude" width="100%">
</p>

<h1 align="center">basilisk-mcp</h1>

<p align="center">
  <b>Talk to <a href="https://github.com/AVSLab/basilisk">Basilisk</a>, or drive it from a dashboard.</b> Plan orbits and tune
  spacecraft attitude control in plain language, or edit, run and plot your own Basilisk scripts in the browser,
  with real Basilisk simulations and 3-D playback in Vizard.
</p>

<p align="center">
  <a href="https://github.com/recepsuluker/basilisk-mcp/actions/workflows/ci.yml"><img src="https://github.com/recepsuluker/basilisk-mcp/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-ISC-blue.svg" alt="License: ISC"></a>
  <img src="https://img.shields.io/badge/python-3.11%20%7C%203.12%20%7C%203.13-blue" alt="Python 3.11–3.13">
  <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey" alt="Windows, macOS, Linux">
  <img src="https://img.shields.io/badge/MCP-server-5598e7" alt="MCP server">
</p>

---

**basilisk-mcp** connects [Claude](https://claude.ai) (or any
[Model Context Protocol](https://modelcontextprotocol.io) client) to **Basilisk**, the
open-source astrodynamics framework from the University of Colorado Boulder. You
describe a spacecraft problem; Claude builds the simulation, runs it with real
Basilisk on your computer, analyzes the results, draws the plots and opens the run
in 3-D.

> *"Run the Basilisk reaction-wheel example, tune the gains so it settles faster, and show it in 3-D."*

Claude answers with numbers you can check (settling time 418 s → 376 s, final error
0.138° → 0.002°), an explanation (the wheels saturate at 0.2 N·m), a comparison
plot, Vizard open on your screen, and, if you ask, the exact Python script it ran.

<p align="center">
  <a href="https://github.com/recepsuluker/vizard-mission-view/blob/master/Documents/MissionView/mission-view.mp4"><img src="https://raw.githubusercontent.com/recepsuluker/vizard-mission-view/master/Documents/MissionView/mission-view.gif" width="100%" alt="A Hohmann transfer from the dashboard, played in Vizard with Mission View: orbit, ground track, night side and spacecraft"></a>
</p>
<p align="center"><sub>A Hohmann transfer from 400 to 1000 km: written and run in the dashboard, played in
<a href="https://github.com/recepsuluker/vizard-mission-view">Vizard with Mission View</a>. <a href="https://github.com/recepsuluker/vizard-mission-view/blob/master/Documents/MissionView/mission-view.mp4">Watch the full video</a> (1 min).</sub></p>

**Contents:** [Two ways to work](#two-ways-to-work) · [What you can ask](#what-you-can-ask) ·
[Get started](#get-started-in-5-minutes) · [Connect your AI assistant](#connect-your-ai-assistant) · [Dashboard](#dashboard) · [Delta-V budgets](#delta-v-budgets) ·
[Vizard with Mission View](#vizard-with-mission-view) · [Orbit Review](#orbit-review) ·
[One-click scenarios](#one-click-scenarios) · [What's inside](#whats-inside) ·
[Why you can trust the numbers](#why-you-can-trust-the-numbers) · [Troubleshooting](#troubleshooting) ·
[Version history](#version-history) · [Roadmap](#roadmap)

## How it fits together

| Step | What happens | Who does it |
|---|---|---|
| 1. Describe | You ask Claude, or write a script in the dashboard | you |
| 2. Build | The scenario becomes a Basilisk script with checked parameters and units | basilisk-mcp |
| 3. Simulate | The script runs on your own computer | [Basilisk](https://github.com/AVSLab/basilisk) |
| 4. Analyze | Orbit, attitude, wheels, drag and delta-v are computed and plotted | basilisk-mcp |
| 5. Look | The recorded run plays in 3-D | [Vizard](https://avslab.github.io/basilisk/Vizard/Vizard.html), or [Vizard with Mission View](https://github.com/recepsuluker/vizard-mission-view) |

Simulations stay on your computer. When you use the chat, Claude sees the results it needs to answer you; the dashboard
works without Claude.

## Two ways to work

| | Chat with Claude | Dashboard |
|---|---|---|
| **You do** | describe the problem in plain language | edit a script, press **Run** |
| **You get** | a validated scenario, results, plots, the exact script | console, figures, live plots, tunable parameters, delta-v budgets, a 3-D Earth view |
| **Runs** | catalogued Basilisk modules assembled by Claude | any Basilisk Python script, including the 100+ official examples |
| **Needs** | the Claude desktop app, or [another assistant](#connect-your-ai-assistant) | only a browser |
| **Start** | `basilisk-mcp install-claude` | `basilisk-mcp dashboard` |

<p align="center">
  <img src="docs/images/dashboard.png" width="100%" alt="The dashboard after a Hohmann transfer: code editor, console, timeline with two burns, live plots, parameters and the executed delta-v">
</p>
<p align="center"><sub>The dashboard after a run: your script on the left, live plots of the recorded messages, a timeline
with the two burns, the parameters it declares, and the delta-v it used.</sub></p>

## What you can ask

| Ask Claude… | You get |
|---|---|
| *"Propagate a 700 km sun-synchronous orbit for three days with and without J2."* | orbit elements, RAAN drift vs. the analytic J2 rate, plots |
| *"Run the reaction-wheel attitude example and tune it to settle under 6 minutes, wheels below 4000 rpm."* | gain sweep, settling times, wheel usage, comparison plot |
| *"Build a 300 kg spacecraft in a 550 km orbit, nadir pointing with three HR12 wheels, starting from a tumble."* | a new scenario from scratch, validated before it runs |
| *"Show it in Vizard."* | the run opens in Basilisk's 3-D visualizer |
| *"Give me the script for that run."* | a standalone Basilisk Python script that reproduces it exactly |

<p align="center">
  <img src="docs/images/j2_orbit_planes.png" width="48%" alt="J2 turns the orbit plane over ten days">
  <img src="docs/images/attitude_gains.png" width="48%" alt="Attitude error for three controller gain sets">
</p>
<p align="center"><sub>Both images come from runs made through basilisk-mcp. Left: J2 turns the orbit plane by
−6.29°/day (analytic −6.27°/day). Right: three controller tunings of Basilisk's reaction-wheel example.</sub></p>

## Get started in 5 minutes

You need **Python 3.11+** and the **[Claude desktop app](https://claude.ai/download)**.
Basilisk itself is installed automatically from PyPI (`bsk`); nothing has to be compiled.

**1. Install**

<details open>
<summary><b>Windows (PowerShell)</b></summary>

```powershell
winget install Python.Python.3.12     # skip if you already have Python 3.11+; then reopen PowerShell
py -3.12 -m pip install pipx
py -3.12 -m pipx ensurepath           # then reopen PowerShell
pipx install "basilisk-mcp[basilisk]"
basilisk-mcp doctor
```
</details>

<details>
<summary><b>macOS / Linux</b></summary>

```bash
python3 -m pip install --user pipx && python3 -m pipx ensurepath   # then reopen the terminal
pipx install "basilisk-mcp[basilisk]"
basilisk-mcp doctor
```
</details>

Plain `pip install "basilisk-mcp[basilisk]"` works too, ideally inside a virtual
environment.

Already installed? `pipx upgrade basilisk-mcp` brings you to the newest version.

To work on the code instead, clone the repository and run
`pip install -e ".[dev]"`.

`doctor` checks that Basilisk imports and runs a short orbit simulation. Every line
should say `[ok]`.

**2. Connect it to Claude**

```powershell
basilisk-mcp install-claude --vizard-auto-open
```

This adds the server to Claude Desktop's configuration, keeps your other servers and
settings, and saves a backup. Then **quit Claude completely** (tray or menu-bar icon
→ *Quit*) and start it again. For ChatGPT, see [Connect your AI assistant](#connect-your-ai-assistant).

**3. (Optional) Install Vizard for 3-D**

Download [Vizard](https://avslab.github.io/basilisk/Vizard/VizardDownload.html) for your
platform and unzip it into your home folder as `Vizard`. Check with
`basilisk-mcp vizard --find`. If you want charts, passes and burns next to the 3-D view, use
[Vizard with Mission View](#vizard-with-mission-view) instead.

**4. Ask**

Open a new chat in Claude and try: *"List the Basilisk templates you can run."* You
should see Claude call tools such as `list_templates` and `create_session`.

Prefer Claude Code, a config file, or the HTTP transport? See
[docs/connecting-claude.md](docs/connecting-claude.md).

## Connect your AI assistant

**No API key is needed.** You sign in to the assistant with your own account, and your plan's usage limits apply.
basilisk-mcp runs on your computer and the assistant calls it from there.

| What you use | AI account | API key |
|---|---|---|
| Chat in the **Claude** desktop app or Claude Code | your Claude account | no |
| Chat in the **ChatGPT** desktop app or Codex | your ChatGPT account | no |
| Dashboard, one-click scenarios, Vizard | none | no |
| The optional Assistant in Orbit Review | none | your own OpenAI or Anthropic key |

**Claude desktop app**

```powershell
basilisk-mcp install-claude
```

Quit Claude completely and start it again.

**Claude Code**

```powershell
claude mcp add basilisk -- basilisk-mcp serve
```

**ChatGPT desktop app and Codex**

```powershell
codex mcp add basilisk -- basilisk-mcp serve
```

Without the `codex` command, open *Settings → MCP servers* in the ChatGPT desktop app, add a server of the type *STDIO*
with the command `basilisk-mcp serve`, and restart the extension. The connection is tested with the Codex command line; the ChatGPT
desktop app shares its configuration but has not been tested by us.

Then ask in a new chat: *"List the Basilisk templates you can run."*

**What the assistant sees.** Simulations run on your computer. The assistant receives your messages and the results it
asks for, such as settling times or a plot, and its provider processes them under your account's terms. If your data
must not leave your computer, use the dashboard: it needs no assistant.

**The claude.ai and chatgpt.com websites cannot use it,** because they cannot reach a program on your computer. The
Vizard download is only the 3-D viewer and does not connect to an assistant.

Details and other clients: [docs/connecting-claude.md](docs/connecting-claude.md).

## Dashboard

Prefer buttons to chat? The dashboard is a local page for the edit, run, look, adjust loop
that Basilisk users otherwise do in a terminal. It needs no Claude account.

```
basilisk-mcp dashboard
```

A browser tab opens on a starter orbit scenario. Press **Run**.

* **Runs what you already have.** Any Basilisk Python script runs unmodified, from its own
  folder. *Get Basilisk examples* brings the official example scenarios into the workspace.
* **Figures without windows.** Every matplotlib figure the script shows appears on the page.
* **Vizard in one click.** Every run with a Basilisk spacecraft is recorded, also when the
  script never enables Vizard, and *Open in Vizard* plays it.
* **Live plots and a timeline** for scripts that add two lines: `watch(...)` a message and
  advance the simulation with `run(sim, stop_time)`. Pause, resume and stop work between chunks.
* **Parameters panel.** Values declared with `param("name", default)` become inputs. Change
  them and restart, or change *live* parameters while the run is paused.
* **Your layout.** Every panel can be maximized or hidden; presets switch between code,
  visualization and analysis views. Earlier runs stay in the history.

<p align="center">
  <img src="docs/images/dashboard-example.png" width="49%" alt="An official Basilisk example scenario run unmodified, with its matplotlib figures shown on the page">
  <img src="docs/images/dashboard-plots.png" width="49%" alt="The visualization layout: timeline and four live plots with the parameter panel">
</p>
<p align="center"><sub>Left: Basilisk's <code>scenarioFormationBasic.py</code>, unmodified, with its figures and a recorded
Vizard file. Right: the visualization layout with live plots of position and velocity.</sub></p>

```python
from basilisk_mcp.dash import event, param, run, watch

dt = param("dt_s", 10.0, min=0.1, max=60)                 # shows up in the Parameters panel
...
watch(sim, "dynTask", sc.scStateOutMsg, ["r_BN_N", "v_BN_N"], label="spacecraft")
sim.InitializeSimulation()
event("TLI burn", 1200.0)                                  # marker on the timeline
run(sim, 6000.0)                                           # live plots, pause, resume, stop
```

These helpers do nothing special outside the dashboard, so the same script still runs with
plain `python`. If Basilisk lives in another Python environment than basilisk-mcp and not in
`~/basilisk/.venv`, point the dashboard at it:
`basilisk-mcp --python path/to/python dashboard`. Full guide:
[docs/dashboard.md](docs/dashboard.md).

## Delta-V budgets

Ask Claude (*"Budget a transfer from a 300 km, 28.5° orbit to GEO with 5 % margin, 2000 kg, Isp 320 s"*) or use the
**Delta-V** panel of the dashboard. Both use the same calculation: Hohmann, bi-elliptic, plane change, combined
altitude and plane change with the optimal split, phasing, deorbit and custom burns, then margin, propellant from the
rocket equation, and whether the propellant on board is enough.

<p align="center">
  <img src="docs/images/delta-v.png" width="100%" alt="The Delta-V panel: a combined transfer to geostationary orbit with margin, propellant per burn and a feasibility verdict">
</p>

In a script, `apply_burn(sc, "Burn 1", t, [prograde, radial, normal])` performs a burn on the simulated spacecraft and
lists it in the panel. `starter_hohmann.py`, which is in every new workspace, shows this for a 400 to 800 km transfer.
Budgets assume impulsive burns and two-body motion; finite-burn, gravity and drag losses are not included.

## Vizard with Mission View

Vizard shows what the spacecraft does. [Our unofficial fork of it](https://github.com/recepsuluker/vizard-mission-view) adds what you would otherwise plot by hand,
on the same clock as the 3-D scene.

<p align="center">
  <img src="https://raw.githubusercontent.com/recepsuluker/vizard-mission-view/master/Documents/MissionView/orbit.jpg" width="100%" alt="Vizard with Mission View: the Earth with an orbit, orbital state, altitude and speed charts, burns and an event timeline">
</p>

| View | What it adds |
|---|---|
| **Orbit** | altitude, speed, orbital elements, charts over the run, and a timeline of burns, eclipses and station passes |
| **Ground** | ground track on a flat map, station coverage, a table of passes and eclipses with CSV export |
| **Attitude** | attitude parameters, body rate, and the angle of each axis to nadir and to the Sun |
| **Delta-V** | every burn with its components and propellant |

<p align="center">
  <img src="https://raw.githubusercontent.com/recepsuluker/vizard-mission-view/master/Documents/MissionView/ground.jpg" width="49%" alt="Ground view: world map with ground track, station circles and a table of passes and eclipses">
  <img src="https://raw.githubusercontent.com/recepsuluker/vizard-mission-view/master/Documents/MissionView/spacecraft.jpg" width="49%" alt="Close view of the spacecraft over East Africa">
</p>

It also has inertial, Earth-fixed and Hill cameras, a presentation mode, and picture and video recording.

**Install (Windows):** download
[VizardMissionView-Windows64.zip](https://github.com/recepsuluker/vizard-mission-view/releases/latest) and unzip it into
your home folder, so that you get `VizardMissionView\VizardMissionView.exe`. The dashboard's **Open in Vizard** button
then finds it by itself. Without it, the button opens the official Vizard. On macOS and Linux, use the official Vizard.

## Orbit Review

`basilisk-mcp orbit-review` opens your newest run on a 3-D Earth with ground track, station passes, eclipses and
coverage. Orbit Review is a local browser viewer that complements Vizard.

<p align="center">
  <img src="docs/images/orbit-review.png" width="49%" alt="Orbit Review: the orbit of a dashboard run around a 3-D Earth with timeline and ground track">
  <img src="docs/images/orbit-review-ground.png" width="49%" alt="Orbit Review: ground track, coverage map and passes over a ground station">
</p>

The ground track and eclipses need the date of the simulation. State it once in the script:

```python
from basilisk_mcp.dash import environment
environment("2026-12-25T02:00:00Z")    # UTC at simulation time 0
```

It also opens runs made through Claude, without a date and so without a ground track, and works on its own:

```bash
basilisk-mcp orbit-review             # your newest recording, with the run history
basilisk-mcp orbit-review --demo      # a synthetic demo fleet
basilisk-mcp orbit-review --export-html OrbitReview-Fleet.html
```

On its own it shows Walker Delta constellations (up to 1,584 satellites) and SGP4 catalogs, compares two runs, and
simulates uplink, downlink and telemetry. These communications are simulations, not live satellite operations. The
optional Assistant can send a numerical summary to OpenAI or Anthropic with your own API key, only after you approve it;
this has not yet been verified with a live model request. See the [Orbit Review guide](docs/orbit-review.md).

## One-click scenarios

Run a scenario and open it in Vizard without opening a chat:

```bash
basilisk-mcp run attitude_feedback_rw            # Basilisk's reaction-wheel example
basilisk-mcp run basic_orbit --duration 86400    # one day of orbit propagation
basilisk-mcp run s1a2b3c4d                       # a scenario you built with Claude
```

```
Run r001 completed in 2.3 s (Basilisk 2.12.2)
  attitude error  82.06 deg -> 0.1378 deg (below 1 deg after 418 s)
  wheels          peak speed 2917 rpm
Opened Vizard: ...\runs\r001\vizard.bin
```

Put these behind desktop shortcuts and each scenario is a double-click:
[docs/one-click.md](docs/one-click.md).

## What's inside

| | |
|---|---|
| **29 MCP tools** | create and edit scenarios, run, analyze (orbit, attitude, actuators, drag, maneuvers), plan a Hohmann transfer, budget delta-v, query, plot, compare, export CSV, export script, open in Vizard |
| **Basilisk modules** | spacecraft hub · gravity (Earth, Moon, Mars, Sun, Venus, Jupiter; J2 for Earth and Mars) · reaction wheels (Honeywell HR12/14/16) · atmospheric drag (exponential Earth atmosphere) · impulsive maneuvers (Δv burns) · external torque · navigation · inertial and nadir pointing · tracking error · MRP feedback control · wheel torque mapping |
| **Templates** | `basic_orbit`, `attitude_feedback_torque`, `attitude_feedback_rw` (mirroring the official Basilisk examples), `nadir_pointing_rw`, `hohmann_transfer` and `drag_decay` |
| **Results** | settling time, final error, wheel speed vs. limit, orbit elements, J2 secular rates, energy drift, drag decay rate vs. theory, total Δv and propellant estimate, plots, CSV |
| **3-D** | any run can record a Vizard file and open it with one call, command or click, in Vizard or in [Vizard with Mission View](https://github.com/recepsuluker/vizard-mission-view) |
| **Dashboard** | local web page: code editor, run control, console, matplotlib figures, live plots with CSV export, timeline, parameter panel, run history, Basilisk's official examples |

Full references: [tools](docs/tools.md) · [modules and parameters](docs/modules.md) ·
[Vizard](docs/vizard.md) · [configuration](docs/configuration.md).

## Why you can trust the numbers

* **It is real Basilisk.** Each run is a generated, standalone Basilisk script executed
  by Basilisk itself. Ask for it with *"export the script"* and rerun it without the
  server.
* **Checked against the official examples.** Tests reproduce
  `scenarioAttitudeFeedbackRW.py` (attitude error, wheel speeds, motor torques) and
  `scenarioBasicOrbit.py` (position and velocity) from the unmodified Basilisk
  examples, check J2 drift against analytic theory, and verify integrator accuracy.
  More than 220 tests run on Windows, macOS and Linux.
* **Safe by design.** Claude can only assemble catalogued Basilisk modules with
  validated, unit-explicit parameters. No tool runs arbitrary code or touches files
  outside the server's data folder, and every run is an isolated, time- and
  memory-limited process. See [SECURITY.md](SECURITY.md).
* **The dashboard is your own terminal in a browser.** It runs the scripts you open, with
  your privileges, so it listens on this computer only and every request needs the
  token from its start-up URL.

## Troubleshooting

| Problem | Fix |
|---|---|
| Claude doesn't use the basilisk tools | Run `basilisk-mcp install-claude` again, then quit Claude from the tray/menu-bar icon and restart it. Older chats may not see new tools: open a new chat. |
| No *Developer* section in Claude's settings | Not needed: `install-claude` edits the configuration file for you. |
| `doctor` says Basilisk can't be imported | Install it in the same environment: `pip install bsk`. |
| A dashboard run fails with `No module named 'Basilisk'` | Start it with the Python that has Basilisk: `basilisk-mcp --python path/to/python dashboard`. |
| Vizard doesn't open | `basilisk-mcp vizard --find`; unzip Vizard to your home folder as `Vizard`, or set `vizard_path` ([docs/vizard.md](docs/vizard.md)). |

More in [docs/connecting-claude.md](docs/connecting-claude.md#8-troubleshooting).

## For developers

* How the server is designed and how to build an MCP server like it:
  [docs/how-mcp-works.md](docs/how-mcp-works.md) and [PLAN.md](PLAN.md)
* Contributing, adding Basilisk modules, regenerating reference data:
  [CONTRIBUTING.md](CONTRIBUTING.md)
* Example results and the script that produces them: [examples/](examples/)

```bash
pip install -e ".[dev]" && pytest
```

## Version history

| Version | Date | What it added |
|---|---|---|
| **0.7.0** | 27 Dec 2026 | delta-v budgets, Orbit Review, every run recorded for Vizard, support for Vizard with Mission View |
| **0.6.0** | 13 Dec 2026 | the dashboard: edit, run and plot your own scripts; first release on PyPI |
| **0.5.0** | 29 Nov 2026 | atmospheric drag, impulsive maneuvers, Hohmann planning |
| **0.4.0** | 20 Nov 2026 | `install-claude`, guide for end users |
| **0.3.0** | 20 Nov 2026 | one-click scenarios with `basilisk-mcp run` |
| **0.2.1** | 20 Nov 2026 | fix: session tools work in Claude Desktop |
| **0.2.0** | 19 Nov 2026 | 3-D playback in Vizard |
| **0.1.0** | 19 Nov 2026 | first version: orbit and attitude simulations from a chat |

Every change is in the [changelog](https://github.com/recepsuluker/basilisk-mcp/blob/main/CHANGELOG.md), and the code of
each version is on the [releases page](https://github.com/recepsuluker/basilisk-mcp/releases).

## Roadmap

**Done:** atmospheric drag and orbit decay · impulsive maneuvers and Hohmann planning ·
the dashboard · delta-v budgets · 3-D Earth view, ground track, station passes and eclipses
in Orbit Review · [Vizard with Mission View](https://github.com/recepsuluker/vizard-mission-view).

**Next:** mission sequences and a targeter · SPICE ephemerides and third-body gravity ·
building C/C++ modules from the dashboard · a standalone launcher for Windows, macOS and
Linux · sensor noise models · Monte Carlo studies. Ideas and pull requests are welcome.

## Acknowledgements

[Basilisk](https://avslab.github.io/basilisk/) is developed by the Autonomous Vehicle
Systems (AVS) Lab at the University of Colorado Boulder together with the Laboratory
for Atmospheric and Space Physics (LASP), and is released under the ISC license. Vizard is
made by the AVS Lab too; Vizard with Mission View is a fork of its open-source project. If you
publish results obtained with Basilisk, please cite it as its documentation describes.
The design of this server was informed by [GMAT-mcp](https://github.com/dcajacob/GMAT-mcp).

basilisk-mcp is a community project and is not affiliated with or endorsed by the AVS
Lab, LASP or Anthropic.

## License

[ISC](LICENSE), the same license as Basilisk.
