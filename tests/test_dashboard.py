"""Dashboard: workspace safety, parameter scan, and running a script end to end."""

import os
import time
import urllib.error
import urllib.request
from urllib.parse import parse_qs, urlsplit

import pytest
from starlette.testclient import TestClient

from basilisk_mcp.config import Settings
from basilisk_mcp.dashboard.app import Workspace, create_app, ensure_starter, scan_params

from .conftest import requires_basilisk

TOKEN = "test-token"


@pytest.fixture
def client(tmp_path):
    workspace = tmp_path / "ws"
    workspace.mkdir()
    app = create_app(Settings(data_dir=tmp_path / "data"), workspace, token=TOKEN, allowed_hosts=("testserver",))
    with TestClient(app, headers={"X-Dash-Token": TOKEN}) as test_client:
        test_client.workspace = workspace
        yield test_client


def wait_for_exit(client, run_id, timeout=60.0):
    deadline = time.time() + timeout
    while time.time() < deadline:
        data = client.get(f"/api/runs/{run_id}/events").json()
        if data["run"]["status"] not in ("starting", "running", "paused"):
            return data
        time.sleep(0.1)
    raise AssertionError("run did not finish")


def test_api_needs_token_and_known_host(client):
    assert client.get("/api/state", headers={"X-Dash-Token": "wrong"}).status_code == 401
    assert client.get("/api/state", headers={"Host": "evil.example"}).status_code == 403
    assert client.get("/api/state").status_code == 200
    assert client.get("/").status_code == 200


def test_workspace_rejects_paths_outside(client, tmp_path):
    (tmp_path / "secret.py").write_text("x = 1", encoding="utf-8")
    assert client.get("/api/file", params={"path": "../secret.py"}).status_code == 400
    assert client.put("/api/file", json={"path": "../evil.py", "content": "x"}).status_code == 400
    assert client.put("/api/file", json={"path": "tool.exe", "content": "x"}).status_code == 400
    with pytest.raises(Exception):
        Workspace(tmp_path / "ws").resolve("")


def test_file_round_trip_and_create_guard(client):
    assert client.put("/api/file", json={"path": "sub/a.py", "content": "x = 1\n", "create": True}).status_code == 200
    assert client.put("/api/file", json={"path": "sub/a.py", "content": "y", "create": True}).status_code == 409
    assert client.get("/api/file", params={"path": "sub/a.py"}).json()["content"] == "x = 1\n"
    assert {"path": "sub/a.py", "editable": True} in client.get("/api/state").json()["files"]


def test_scan_params_reads_literals_only():
    source = (
        'from basilisk_mcp import dash\n'
        'a = param("dt_s", 10.0, min=0.1, max=60, description="step")\n'
        'b = dash.param("name", "leo", on_change=print)\n'
        'c = param(key, 1.0)\n'
        'd = param("bad", compute())\n'
    )
    found = {p["name"]: p for p in scan_params(source)}
    assert set(found) == {"dt_s", "name"}
    assert found["dt_s"]["min"] == 0.1 and found["dt_s"]["description"] == "step"
    assert found["name"]["live"] is True
    assert scan_params("def broken(:") == []


def test_run_streams_logs_events_figures_and_params(client):
    script = (
        "import matplotlib.pyplot as plt\n"
        "from basilisk_mcp.dash import event, param, active\n"
        "gain = param('gain', 1.5)\n"
        "print('gain', gain, 'active', active())\n"
        "event('burn', 12.5)\n"
        "plt.figure(); plt.plot([0, 1], [0, gain]); plt.title('response'); plt.show()\n"
    )
    client.put("/api/file", json={"path": "demo.py", "content": script})
    run = client.post("/api/runs", json={"path": "demo.py", "params": {"gain": 4}}).json()
    data = wait_for_exit(client, run["id"])
    assert data["run"]["status"] == "ok", data["events"]
    kinds = [e["t"] for e in data["events"]]
    assert {"started", "param", "event", "figure", "exit"} <= set(kinds)
    assert any(e["t"] == "log" and e["text"] == "gain 4.0 active True" for e in data["events"])
    figure = next(e for e in data["events"] if e["t"] == "figure")
    image = client.get(f"/api/runs/{run['id']}/files/{figure['file']}")
    assert image.status_code == 200 and image.content[:4] == b"\x89PNG"
    assert client.get(f"/api/runs/{run['id']}/files/run.json").status_code == 200
    assert client.get(f"/api/runs/{run['id']}/files/events.jsonl").status_code == 404


def test_failed_script_shows_only_the_users_traceback(client):
    client.put("/api/file", json={"path": "bad.py", "content": "raise ValueError('boom')\n"})
    run = client.post("/api/runs", json={"path": "bad.py"}).json()
    data = wait_for_exit(client, run["id"])
    text = "\n".join(e["text"] for e in data["events"] if e["t"] == "log")
    assert data["run"]["status"] == "failed" and "ValueError: boom" in text
    assert "runpy" not in text and "launch.py" not in text


def test_stop_ends_a_script_that_ignores_the_dashboard(client):
    client.put("/api/file", json={"path": "sleepy.py", "content": "import time\nprint('zzz')\ntime.sleep(120)\n"})
    run = client.post("/api/runs", json={"path": "sleepy.py"}).json()
    assert client.post("/api/runs", json={"path": "sleepy.py"}).status_code == 409
    time.sleep(1.0)
    assert client.post(f"/api/runs/{run['id']}/control", json={"action": "stop"}).status_code == 200
    data = wait_for_exit(client, run["id"], timeout=20)
    assert data["run"]["status"] == "stopped"
    assert client.post(f"/api/runs/{run['id']}/control", json={"action": "stop"}).status_code == 409


def test_only_python_scripts_run(client):
    client.put("/api/file", json={"path": "ctrl.cpp", "content": "int main(){}\n"})
    assert client.post("/api/runs", json={"path": "ctrl.cpp"}).status_code == 400
    assert client.post("/api/runs", json={"path": "missing.py"}).status_code == 400


@requires_basilisk
def test_starter_scenario_streams_live_data_and_csv(client):
    pytest.importorskip("Basilisk")
    ensure_starter(client.workspace)
    run = client.post("/api/runs", json={"path": "starter_orbit.py", "params": {"orbits": 1}}).json()
    data = wait_for_exit(client, run["id"], timeout=120)
    assert data["run"]["status"] == "ok", [e for e in data["events"] if e["t"] == "log"]
    total = data["total"]
    events = []
    while len(events) < total:
        events += client.get(f"/api/runs/{run['id']}/events", params={"from": len(events)}).json()["events"]
    assert sum(e["t"] == "data" for e in events) >= 100
    assert events[-1]["t"] == "exit"
    csv = client.get(f"/api/runs/{run['id']}/data.csv", params={"label": "spacecraft"}).text.splitlines()
    assert csv[0] == "time_s,r_BN_N_1,r_BN_N_2,r_BN_N_3,v_BN_N_1,v_BN_N_2,v_BN_N_3" and len(csv) > 100


@requires_basilisk
def test_unmodified_script_gets_a_vizard_file(client):
    pytest.importorskip("Basilisk")
    script = (
        "from Basilisk.simulation import spacecraft\n"
        "from Basilisk.utilities import SimulationBaseClass, macros, vizSupport\n"
        "sim = SimulationBaseClass.SimBaseClass()\n"
        "sim.CreateNewProcess('p').addTask(sim.CreateNewTask('t', macros.sec2nano(1.0)))\n"
        "sc = spacecraft.Spacecraft()\n"
        "sc.ModelTag = 'sat'\n"
        "sim.AddModelToTask('t', sc)\n"
        "sc.hub.r_CN_NInit = [7e6, 0, 0]\n"
        "sc.hub.v_CN_NInit = [0, 7500, 0]\n"
        "if vizSupport.vizFound:\n"
        "    vizSupport.enableUnityVisualization(sim, 't', sc)\n"
        "sim.InitializeSimulation()\n"
        "sim.ConfigureStopTime(macros.sec2nano(20.0))\n"
        "sim.ExecuteSimulation()\n"
    )
    client.put("/api/file", json={"path": "viz.py", "content": script})
    run = client.post("/api/runs", json={"path": "viz.py"}).json()
    data = wait_for_exit(client, run["id"], timeout=120)
    assert data["run"]["status"] == "ok", [e for e in data["events"] if e["t"] == "log"]
    assert any(e["t"] == "vizard" for e in data["events"])
    manager = client.app.state.manager
    target = manager.vizard_file(manager.get(run["id"]))
    assert target is not None and target.name == "vizard.bin" and target.stat().st_size > 0


POSITION = (
    "import json\n"
    "from basilisk_mcp.dash import SENTINEL\n"
    "print(SENTINEL + json.dumps({'t': 'data', 'label': 'sat', 'time': [0.0, 10.0], 'fields':"
    " {'r_BN_N': [[7e6, 0, 0], [7e6, 75e3, 0]], 'v_BN_N': [[0, 7500, 0], [0, 7500, 0]]}}))\n"
)


@pytest.fixture
def local_client(tmp_path):
    """Like ``client``, but reached through the loopback address, as Orbit Review requires."""
    app = create_app(Settings(data_dir=tmp_path / "data"), tmp_path / "ws", token=TOKEN,
                     allowed_hosts=("127.0.0.1", "lab-pc"))
    with TestClient(app, base_url="http://127.0.0.1:8765", headers={"X-Dash-Token": TOKEN}) as test_client:
        yield test_client


def finished_run(client, script):
    client.put("/api/file", json={"path": "review.py", "content": script})
    run = client.post("/api/runs", json={"path": "review.py"}).json()
    data = wait_for_exit(client, run["id"])
    assert data["run"]["status"] == "ok", data["events"]
    return run["id"]


def test_orbit_review_opens_runs_on_one_shared_server(local_client):
    review = local_client.app.state.review
    first, second = finished_run(local_client, POSITION), finished_run(local_client, POSITION)
    assert review.server is None
    urls = []
    for run_id in (first, second):
        response = local_client.post(f"/api/runs/{run_id}/orbit-review", json={})
        assert response.status_code == 200, response.text
        urls.append(urlsplit(response.json()["url"]))
        assert parse_qs(urls[-1].fragment)["run"] == [f"dashboard/{run_id}"]
    assert urls[0].hostname == "127.0.0.1" and urls[0].netloc == urls[1].netloc
    page = f"http://{urls[0].netloc}/"
    with urllib.request.urlopen(page, timeout=10) as response:
        assert response.status == 200 and b"Orbit Review" in response.read()
    review.close()
    with pytest.raises(urllib.error.URLError):
        urllib.request.urlopen(page, timeout=2)


def test_orbit_review_needs_token_and_loopback_host(local_client):
    path = f"/api/runs/{finished_run(local_client, POSITION)}/orbit-review"
    assert local_client.post(path, headers={"X-Dash-Token": "wrong"}).status_code == 401
    assert local_client.post(path, headers={"Host": "evil.example"}).status_code == 403
    assert local_client.post("/api/runs/9999/orbit-review").status_code == 404
    remote = local_client.post(path, headers={"Host": "lab-pc:8765"})
    assert remote.status_code == 409 and "127.0.0.1" in remote.json()["error"]
    assert local_client.app.state.review.server is None


def test_orbit_review_explains_unusable_runs(local_client, monkeypatch):
    run_id = finished_run(local_client, "print('no data')\n")
    response = local_client.post(f"/api/runs/{run_id}/orbit-review")
    assert response.status_code == 404 and "r_BN_N" in response.json()["error"]

    run_id = finished_run(local_client, POSITION)
    path = f"/api/runs/{run_id}/orbit-review"
    run = local_client.app.state.manager.get(run_id)
    run.status = "running"
    assert "in progress" in local_client.post(path).json()["error"]
    run.status = "ok"
    with monkeypatch.context() as patch:
        patch.setattr("basilisk_mcp.orbit_review.review.LIMIT", 10)
        assert local_client.post(path).status_code == 413
    with open(run.folder / "events.jsonl", "a", encoding="utf-8") as handle:
        handle.write('{"t": "da')
    assert "incomplete" in local_client.post(path).json()["error"]


def test_orbit_review_copies_a_vizard_file_saved_elsewhere(local_client, tmp_path):
    saved = tmp_path / "ws" / "mine.bin"
    script = (
        "import json\nfrom pathlib import Path\nfrom basilisk_mcp.dash import SENTINEL\n"
        "Path('mine.bin').write_bytes(b'viz')\n"
        "print(SENTINEL + json.dumps({'t': 'vizard', 'file': str(Path('mine.bin').resolve())}))\n"
    )
    first, second = finished_run(local_client, script), finished_run(local_client, script)
    assert local_client.post(f"/api/runs/{second}/orbit-review").status_code == 200
    run = local_client.app.state.manager.get(second)
    assert (run.folder / "vizard.bin").read_bytes() == b"viz" and saved.is_file()
    os.utime(saved, (time.time() + 60, time.time() + 60))
    stale = local_client.post(f"/api/runs/{first}/orbit-review")
    assert stale.status_code == 409 and "mine.bin" in stale.json()["error"]


def test_orbit_review_finds_positions_after_a_long_log(local_client):
    script = "for _ in range(30000): print('x' * 60)\n" + POSITION
    run_id = finished_run(local_client, script)
    assert local_client.post(f"/api/runs/{run_id}/orbit-review").status_code == 200


VIZARD_ONLY = '''
from Basilisk.simulation import spacecraft
from Basilisk.utilities import SimulationBaseClass, macros, simIncludeGravBody, vizSupport
sim = SimulationBaseClass.SimBaseClass()
sim.CreateNewProcess("p").addTask(sim.CreateNewTask("t", macros.sec2nano(10.0)))
sc = spacecraft.Spacecraft()
sc.ModelTag = "sat"
sim.AddModelToTask("t", sc)
gravity = simIncludeGravBody.gravBodyFactory()
gravity.createEarth().isCentralBody = True
gravity.addBodiesTo(sc)
sc.hub.r_CN_NInit = [[7.0e6], [0.0], [0.0]]
sc.hub.v_CN_NInit = [[0.0], [7.5e3], [0.0]]
vizSupport.enableUnityVisualization(sim, "t", sc, saveFile=__file__)
sim.InitializeSimulation()
sim.ConfigureStopTime(macros.sec2nano(600.0))
sim.ExecuteSimulation()
'''


@requires_basilisk
def test_vizard_file_named_after_the_script_is_not_the_script(local_client):
    run_id = finished_run(local_client, VIZARD_ONLY)
    manager = local_client.app.state.manager
    recording = manager.vizard_file(manager.get(run_id))
    assert recording.name.endswith("_UnityViz.bin") and recording.parent.name == "_VizFiles"
    assert local_client.post(f"/api/runs/{run_id}/orbit-review").status_code == 200
    assert (manager.get(run_id).folder / "vizard.bin").read_bytes() == recording.read_bytes()


NEVER_ENABLES_VIZARD = VIZARD_ONLY.replace(
    'vizSupport.enableUnityVisualization(sim, "t", sc, saveFile=__file__)\n', "").replace(", vizSupport", "")


@requires_basilisk
def test_scripts_that_never_enable_vizard_are_recorded(local_client, monkeypatch):
    run_id = finished_run(local_client, NEVER_ENABLES_VIZARD)
    manager = local_client.app.state.manager
    recording = manager.vizard_file(manager.get(run_id))
    assert recording == manager.get(run_id).folder / "vizard.bin" and recording.stat().st_size > 1000
    launched = []
    monkeypatch.setattr("basilisk_mcp.dashboard.app.vizard.launch",
                        lambda settings, target: launched.append(target) or {"file": str(target)})
    assert local_client.post(f"/api/runs/{run_id}/vizard").status_code == 200
    assert launched == [recording]
    assert local_client.post(f"/api/runs/{run_id}/orbit-review").status_code == 200


@requires_basilisk
def test_automatic_recording_is_bounded_and_keeps_the_plot_style(local_client):
    script = ("import matplotlib\n"
              + NEVER_ENABLES_VIZARD.replace("600.0", "2.0e6").replace("sec2nano(10.0)", "sec2nano(20.0)")
              .replace("sim.Initialize", "before = dict(matplotlib.rcParams)\nsim.Initialize")
              + "assert dict(matplotlib.rcParams) == before\nprint('frames', sim.TaskList[-1].TaskData.TaskPeriod)\n")
    run_id = finished_run(local_client, script)
    logs = [e for e in local_client.get(f"/api/runs/{run_id}/events").json()["events"] if e["t"] == "log"]
    assert any("frames 200000000000" in str(e) for e in logs), logs  # 1e5 steps of 20 s: one frame every 200 s
