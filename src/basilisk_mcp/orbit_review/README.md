# Orbit Review Fleet — AI-assisted mission viewer

Orbit Review is an independent, local browser-based viewer for Basilisk recordings, constellation exploration and mission analysis. It is an optional companion to Vizard, not a fork of Vizard or a replacement for its full visualization features.

**Status:** engineering preview (0.3). The interface, built-in analysis, reports and documentation are in English. You can use the viewer offline without an AI account.

## Quick start

Orbit Review ships with basilisk-mcp (Python 3.11+):

```bash
pipx install "basilisk-mcp[basilisk]"
basilisk-mcp orbit-review
```

The viewer opens in the default browser, shows your newest recording and offers the history of completed runs. Without recordings, or with `--demo`, it shows the synthetic ATLAS constellation. The local server listens only on 127.0.0.1. Keep the terminal open while using it; press Ctrl+C to stop.

```bash
basilisk-mcp orbit-review --demo
basilisk-mcp orbit-review --run s01234567/r001 --time 860
basilisk-mcp --data-dir /path/to/data orbit-review
```

Use the actual session/run ID from the history. Dashboard run IDs have the form `dashboard/<id>`. The ordinary Basilisk configuration and data-directory precedence are respected. After a dashboard run, the **Open in Orbit Review** button opens it directly.

To create one self-contained HTML file for offline use:

```bash
basilisk-mcp orbit-review --export-html OrbitReview-Fleet.html
```

Open the exported file in a current Chrome or Edge browser. All drawing assets and the SGP4 library are embedded. Local history, live catalog fetch and direct AI API access require the local launcher; manual file import, demo scenarios, analysis and manual AI summary copying work offline.

From the source folder `src/basilisk_mcp/orbit_review/`, you can also run `python review.py`, or double-click `Start.cmd` on Windows. `Latest.cmd` opens the newest supported recording.

## Workspaces

| Workspace | Capabilities |
|---|---|
| Overview | Interactive Earth and constellation rendering, selected orbit, spacecraft parameters, ground track and visibility |
| Attitude | Body axes, MRP/quaternion, available reaction-wheel speed/torque, optional Wavefront OBJ mesh |
| Ground | Geometric station access, coverage grid, passes, eclipses and mission timeline |
| Analysis | A/B comparison, CSV residuals and instantaneous perigee Monte Carlo |
| Link | Virtual uplink/downlink, file queue, delivery/retrieval, data generation and sensor buffer |
| Telemetry | CSV housekeeping channels, sample statistics, threshold events and exports |

Use **Fleet management** to create a Walker Delta constellation (6×8, 12×12, 36×20 or 72×22 presets; maximum 1,584 shell spacecraft), add up to 32 custom circular LEO spacecraft, search by name or NORAD ID, add targets to a watchlist and follow a selected spacecraft. The constellation model is synthetic. Save and restore scenario settings, watchlist, selected spacecraft, epoch-relative time and selected station; temporary file contents are not saved.

Use the eye icon to change the Earth-fixed or inertial reference frame, set an altitude filter and access quick targets. Shift-click the 2D ground map to add a station. Press 1–6 to switch workspaces, Space to play/pause, and left/right arrows to step through samples.

## Orbital catalogs

Import GP CSV, OMM JSON or TLE through **Fleet management → GP / TLE catalog**. The bundled Satellite.js 6.0.1 propagates the elements using SGP4 in the TEME frame. Positions are calculated predictions, not live measured positions.

The local launcher can fetch public CelesTrak stations, Starlink, GPS or science groups on demand. It caches each group for 15 minutes. Import a file instead when the server is offline. Up to 25,000 input records may be read; the first 1,800 are propagated. Duplicate and invalid elements are omitted. Available record counts and accepted records appear in the parameters.

The bundled station sample contains 17 real historical CelesTrak records. Its UTC acquisition date is recorded in `examples/CelesTrak-Source.json`. This archived example does not refresh automatically. A current imported catalog has a **Now** control; the displayed sample window is 24 hours beginning two hours before initial import. Stale elements reduce prediction accuracy. Neither the catalog nor SGP4 provides spacecraft attitude, battery, temperature or actual telemetry.

## Simulated communications and file transfers

In **Link**, select **Uplink** to queue a local file of up to 8 MB. Progress is computed while simulation time advances through geometric station contacts. Once delivered, use **Return download** to queue the same file for downlink and **Save** after delivery. **Telemetry packet** queues a CSV up to the selected time. Go to delivery to jump to a completed transfer. Rewinding playback also rewinds calculated delivery state.

- A maximum of 12 jobs and 32 MB per spacecraft queue; files remain in browser memory and disappear when the page closes.
- Uplink and downlink are independent; same-direction jobs run FIFO. Downlink files use available capacity before the sensor buffer drains.
- Transfer intervals require both sampled endpoints to be above the station elevation mask. Rates include a fixed 90% protocol efficiency, an elevation factor and configured packet loss.
- Sensor data is generated continuously in a separate buffer; storage overflow is tracked. Rates are Mbit/s and volumes are decimal MB.
- Zero rate or 100% packet loss stops that transfer. Changing station or settings recalculates the entire time series.
- No RF hardware, modem driver, link budget, real command execution, multi-station resource allocation or inter-satellite routing is implemented. **No file is transmitted to a physical spacecraft.**

## Telemetry and recorded runs

Import a housekeeping CSV in Telemetry containing these columns:

```csv
t_s,temperature_c,battery_pct
0,24,90
600,32,71
860,62,45
1100,39,17
```

Timestamps are seconds from the run origin and must increase. Battery values are percentages (0–100). Adjacent samples are linearly interpolated; long gaps (over three median sample intervals) remain missing. Data is attached only to the selected spacecraft. ATLAS and POYRAZ housekeeping is synthetic. Missing sensor data from an imported catalog or Basilisk recording is not fabricated. Threshold events are not fault diagnoses.

For Basilisk runs, select the files from one run together: `vizard.bin`, `results.npz`, `spec.json` and `summary.json`. For dashboard runs, `events.jsonl` and `params.json` are also supported. BIN or NPZ can be imported alone. The reader supports a bounded subset of Vizard's length-prefixed Protobuf records and C-order 32/64-bit little-endian numeric NPY arrays inside NPZ. No pickle or object arrays. Limits: 128 MiB per import, up to 240,000 samples per spacecraft, up to 240,000 total spacecraft frames in BIN. The supported central body is Earth. Source units are m, m/s, rad/s, Nm and seconds (BIN timestamps are ns); display uses km, km/s, degrees and rpm.

For dashboard runs, call `environment("2026-12-25T02:00:00Z")` from `basilisk_mcp.dash` in the script to state the UTC date of simulation time 0. Earth rotation (GMST) and an analytic Sun position are then computed from it and labeled **Computed**; values recorded in a Vizard file take precedence. Precession, nutation and UT1−UTC are neglected.

If Earth rotation or Sun position is unavailable and no date is stated, you may explicitly enable an approximate environment model. It uses a fixed spin rate and Sun direction; this is not an absolute pass prediction.

## AI-assisted analysis

**Assistant** has deterministic local questions, plus an optional workflow for your own ChatGPT or Claude account.

1. Choose a local question, or type your own engineering question.
2. **Copy summary** lets you inspect and paste the numerical snapshot into your own chat. No account connection is required.
3. **Connection test → Chat test** gives a random challenge and synthetic arithmetic. Paste the reply to verify the code and answer. This tests manual text exchange only.
4. For a direct API integration, configure the selected provider's API key and a model ID available in your API account in your local environment, then launch the viewer. Do not paste credentials into the page, a chat or GitHub:
   - OpenAI: `OPENAI_API_KEY`, `ORBIT_OPENAI_MODEL`
   - Anthropic: `ANTHROPIC_API_KEY`, `ORBIT_CLAUDE_MODEL`
5. Use **API preview** to review exactly the question and numerical summary before clicking **Send this data**. A separate synthetic API challenge in Connection test verifies that the selected model returns the random code.

The launcher accepts a bounded numeric schema, not arbitrary files or local paths. It calls the official provider endpoints; OpenAI requests set `store: false`. API access and billing are separate from chat subscriptions. This project does not collect or reuse chat subscription tokens. Provider adapters and challenge tests use mocked responses in automated tests. **A successful live model request has not yet been verified.** A prior Claude native MCP client connection succeeded but its model request failed due to DNS. Users should run their own live API test if they need this feature.

## Optional read-only MCP server

Orbit Review can be added as a second local MCP server without changing the existing Basilisk MCP service:

```bash
basilisk-mcp orbit-review --mcp
```

Example client configuration (merge this entry into the client's existing configuration rather than replacing it):

```json
{
  "mcpServers": {
    "orbit-review": {
      "command": "basilisk-mcp",
      "args": ["orbit-review", "--mcp"]
    }
  }
}
```

Use the absolute executable path if the client does not inherit the shell PATH. For a custom data location, put `--data-dir` and the directory before `orbit-review`. The client must support local stdio MCP; web-only clients cannot connect to a localhost stdio service directly. The existing Claude connection can remain in place.

| Tool | Read-only operation |
|---|---|
| `list_orbit_runs` | List completed local recordings |
| `get_orbit_parameters` | Read the selected run's configuration and summary |
| `get_orbit_sample` | Retrieve nearest original NPZ recorder values |
| `open_orbit_review` | Open a selected run in the local viewer |
| `open_fleet_studio` | Open the fleet viewer |
| `verify_orbit_connection` | Return a synthetic MCP protocol challenge |
| `get_review_snapshot` | Retrieve a numerical snapshot explicitly shared from the viewer |

When started by that MCP client, **Share snapshot via MCP** makes the current numerical snapshot available in the same session's memory. **Clear shared snapshot** removes it. Only share mission information authorized for your AI client. The server does not automatically alter client config, run Basilisk scripts, send physical commands or expose arbitrary filesystem paths.

## Engineering limitations

- Coverage is the selected spacecraft's geometric visibility at 3° cell centers, not combined constellation coverage. Spherical Earth, geocentric latitude and sea-level stations are used; terrain and antenna patterns are not included.
- A/B comparisons interpolate B at shared relative A timestamps. Verify compatible epochs, references and physical quantities.
- Monte Carlo adds independent Gaussian errors to the selected Cartesian state and estimates instantaneous two-body perigee, using fixed seed 2416. It does not rerun Basilisk dynamics.
- Models are suitable for engineering demonstrations, internal pilots and academic evaluation, not independently qualified flight operations. Enterprise SSO, multi-user authorization and audit logging are not included.
- Vizard still provides capabilities beyond this preview. This project is not affiliated with or endorsed by the AVS Lab, STK, NASA, CelesTrak, OpenAI or Anthropic.

## Development and validation

```bash
cd src/basilisk_mcp/orbit_review
python -B build.py
node tests/records.cjs examples/sample
python -B tests/bridge.py
python -B tests/acceptance.py
```

Use a modern Node.js (22+), NumPy, MCP, and Playwright with Chromium. Install Playwright with `pip install playwright` and its browser with `python -m playwright install chromium` (Windows uses the installed Chrome channel by default). `ORBIT_TEST_BROWSER` can specify a browser executable. Run tests without provider keys or real external calls. Automated tests cover data readers, numerical geometry and eclipse, A/B, Monte Carlo, offline HTTP and MCP, a 1,584-spacecraft shell, custom targets, scenario round-trip, file byte equality, rewind, loss, sensor thresholds, historical SGP4 records and responsive workspaces.

## Credits and license

Orbit Review is released under the repository's ISC license. The independent design takes inspiration from [Orbital Atlas](https://mancap314.github.io/orbital-atlas/), [Basilisk Vizard](https://hanspeterschaub.info/basilisk/Vizard/Vizard.html), and common astrodynamics workflows. No proprietary source code, Unity models or interface assets are copied.

[Satellite.js](https://github.com/shashwatak/satellite-js) is vendored under its MIT license; see `vendor/satellite-LICENSE.md`. NASA Blue Marble imagery, Natural Earth geographic data and Basemap notices are credited in `NOTICE.txt`. GP formats are documented by [CelesTrak](https://celestrak.org/NORAD/documentation/gp-data-formats.php).
