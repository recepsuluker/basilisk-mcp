"""Local web dashboard: edit a Basilisk script, run it, watch plots and logs, tune parameters.

The dashboard executes the user's own scripts with the user's own privileges, like a
terminal would. It is therefore bound to localhost by default and every API call needs
the random token that is part of the URL printed at start-up.
"""

from __future__ import annotations

import ast
import inspect
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import threading
import time
from contextlib import asynccontextmanager
from dataclasses import replace
from pathlib import Path

from starlette.applications import Starlette
from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import FileResponse, HTMLResponse, JSONResponse, PlainTextResponse, Response
from starlette.routing import Route

from .. import __version__, deltav, vizard
from .. import dash as dash_module
from ..config import Settings
from ..errors import BskMcpError
from ..orbit_review.review import LIMIT, History, Local
from . import examples

STATIC = Path(__file__).parent / "static"
EDITABLE = {".py", ".cpp", ".cc", ".cxx", ".c", ".h", ".hpp", ".i", ".toml", ".json", ".txt", ".md", ".csv",
            ".yaml", ".yml", ".cfg", ".ini", ".rst", ".cmake"}
SKIP_DIRS = {".git", "__pycache__", "_VizFiles", "node_modules", ".venv", "venv", ".idea", ".vscode", "build"}
MAX_FILE_BYTES = 2_000_000
MAX_FILES_LISTED = 4000
MAX_EVENTS = 200_000
MAX_LOG_LINE = 4000
ANSI = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")


class ApiError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


# ---------------------------------------------------------------- workspace


class Workspace:
    """The folder whose files the dashboard may list, edit and run."""

    def __init__(self, root: Path):
        self.root = root.expanduser().resolve()
        self.root.mkdir(parents=True, exist_ok=True)

    def resolve(self, relative: str) -> Path:
        if not relative or "\x00" in relative:
            raise ApiError(400, "Missing file path.")
        path = (self.root / relative).resolve()
        if path != self.root and self.root not in path.parents:
            raise ApiError(400, "The path is outside the workspace.")
        return path

    def listing(self) -> list[dict]:
        out: list[dict] = []
        for folder, dirs, files in os.walk(self.root):
            dirs[:] = sorted(d for d in dirs if d not in SKIP_DIRS and not d.startswith("."))
            base = Path(folder)
            for name in sorted(files):
                if name.startswith(".") or name.endswith((".pyc", ".bin")):
                    continue
                path = base / name
                out.append({"path": path.relative_to(self.root).as_posix(),
                            "editable": path.suffix.lower() in EDITABLE})
                if len(out) >= MAX_FILES_LISTED:
                    return out
        return out

    def read(self, relative: str) -> str:
        path = self.resolve(relative)
        if not path.is_file():
            raise ApiError(404, f"{relative} does not exist.")
        if path.stat().st_size > MAX_FILE_BYTES:
            raise ApiError(413, f"{relative} is too large to edit here.")
        return path.read_text(encoding="utf-8", errors="replace")

    def write(self, relative: str, content: str) -> None:
        path = self.resolve(relative)
        if path.suffix.lower() not in EDITABLE:
            raise ApiError(400, f"Files of type {path.suffix or '(none)'} cannot be edited here.")
        if len(content.encode("utf-8")) > MAX_FILE_BYTES:
            raise ApiError(413, "The file is too large.")
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8", newline="\n")


def scan_params(source: str) -> list[dict]:
    """Find ``param("name", default, ...)`` calls with literal arguments, without running the script."""
    try:
        tree = ast.parse(source)
    except SyntaxError:
        return []
    found: dict[str, dict] = {}
    for node in ast.walk(tree):
        if not isinstance(node, ast.Call):
            continue
        func = node.func
        name = func.id if isinstance(func, ast.Name) else func.attr if isinstance(func, ast.Attribute) else None
        if name != "param" or len(node.args) < 2:
            continue
        try:
            key = ast.literal_eval(node.args[0])
            default = ast.literal_eval(node.args[1])
        except (ValueError, SyntaxError):
            continue
        if not isinstance(key, str) or not isinstance(default, (int, float, bool, str)):
            continue
        entry = {"name": key, "default": default, "min": None, "max": None, "step": None, "description": "",
                 "live": False}
        for keyword in node.keywords:
            if keyword.arg in ("min", "max", "step", "description"):
                try:
                    entry[keyword.arg] = ast.literal_eval(keyword.value)
                except (ValueError, SyntaxError):
                    pass
            elif keyword.arg == "on_change":
                entry["live"] = True
        found[key] = entry
    return list(found.values())


# ---------------------------------------------------------------- runs


class Run:
    def __init__(self, run_id: str, folder: Path, script: Path, relative: str, params: dict):
        self.id = run_id
        self.folder = folder
        self.script = script
        self.relative = relative
        self.params = params
        self.events: list[dict] = []
        self.status = "starting"
        self.started = time.time()
        self.ended: float | None = None
        self.exit_code: int | None = None
        self.process: subprocess.Popen | None = None
        self.lock = threading.Lock()
        self.control_seq = 0
        self.stop_requested = False
        self._log = None

    def add(self, event: dict) -> None:
        with self.lock:
            if len(self.events) >= MAX_EVENTS:
                return
            event["i"] = len(self.events)
            self.events.append(event)
            if self._log is not None:
                self._log.write(json.dumps(event) + "\n")
                self._log.flush()

    def summary(self) -> dict:
        return {"id": self.id, "script": self.relative, "status": self.status, "started": self.started,
                "ended": self.ended, "exit_code": self.exit_code, "params": self.params}

    def write_control(self, action: str, params: dict | None = None) -> None:
        self.control_seq += 1
        payload = {"action": action, "seq": self.control_seq, "params": params or {}}
        target = self.folder / "control.json"
        temp = self.folder / "control.json.tmp"
        temp.write_text(json.dumps(payload), encoding="utf-8")
        for attempt in range(20):
            try:
                os.replace(temp, target)
                return
            except PermissionError:  # Windows: the script is reading the file right now
                if attempt == 19:
                    raise
                time.sleep(0.02)


class RunManager:
    def __init__(self, settings: Settings, workspace: Workspace):
        self.settings = settings
        self.workspace = workspace
        self.root = settings.data_dir / "dashboard"
        self.runs_dir = self.root / "runs"
        self.runs_dir.mkdir(parents=True, exist_ok=True)
        self.shim = self._install_shim()
        self.runs: dict[str, Run] = {}
        self.order: list[str] = []
        self.lock = threading.Lock()
        self._load_history()

    def _install_shim(self) -> Path:
        """Copy the tiny ``basilisk_mcp.dash`` helper where any worker interpreter can import it."""
        shim = self.root / "shim"
        package = shim / "basilisk_mcp" / "dash"
        package.mkdir(parents=True, exist_ok=True)
        (shim / "basilisk_mcp" / "__init__.py").write_text(f'__version__ = "{__version__}"\n', encoding="utf-8")
        source = Path(dash_module.__file__).parent
        for name in ("__init__.py", "launch.py"):
            shutil.copyfile(source / name, package / name)
        return shim

    def _load_history(self) -> None:
        for folder in sorted(p for p in self.runs_dir.iterdir() if p.is_dir()):
            meta = folder / "run.json"
            if not meta.is_file():
                continue
            try:
                info = json.loads(meta.read_text(encoding="utf-8"))
            except ValueError:
                continue
            run = Run(info["id"], folder, Path(info.get("script_path", "")), info.get("script", ""),
                      info.get("params", {}))
            run.status = info.get("status", "failed") if info.get("status") not in ("running", "starting") \
                else "interrupted"
            run.started, run.ended, run.exit_code = info.get("started", 0), info.get("ended"), info.get("exit_code")
            self.runs[run.id] = run
            self.order.append(run.id)

    def _events_of(self, run: Run) -> list[dict]:
        if not run.events and run.process is None:
            log = run.folder / "events.jsonl"
            if log.is_file():
                with open(log, encoding="utf-8") as handle:
                    for line in handle:
                        try:
                            run.events.append(json.loads(line))
                        except ValueError:
                            break
        return run.events

    def get(self, run_id: str) -> Run:
        run = self.runs.get(run_id)
        if run is None:
            raise ApiError(404, f"Run {run_id} does not exist.")
        return run

    def active(self) -> Run | None:
        for run_id in reversed(self.order):
            run = self.runs[run_id]
            if run.status in ("starting", "running", "paused"):
                return run
        return None

    def start(self, relative: str, params: dict) -> Run:
        script = self.workspace.resolve(relative)
        if script.suffix.lower() != ".py" or not script.is_file():
            raise ApiError(400, "Choose a Python script (.py) to run. C/C++ files are edited here and used by it.")
        with self.lock:
            if self.active() is not None:
                raise ApiError(409, "A run is already in progress. Stop it first.")
            number = 1 + max((int(r) for r in self.order if r.isdigit()), default=0)
            run_id = f"{number:04d}"
            folder = self.runs_dir / run_id
            folder.mkdir(parents=True)
            run = Run(run_id, folder, script, relative, params)
            self.runs[run_id] = run
            self.order.append(run_id)
        (folder / "params.json").write_text(json.dumps(params), encoding="utf-8")
        shutil.copyfile(script, folder / ("script_" + script.name))
        run.write_control("run")
        run._log = open(folder / "events.jsonl", "w", encoding="utf-8")  # noqa: SIM115 - closed in _finish
        env = dict(os.environ)
        env.update({
            "BSK_DASH": "1", "BSK_DASH_RUN_DIR": str(folder), "BSK_DASH_PARAMS": str(folder / "params.json"),
            "BSK_DASH_CONTROL": str(folder / "control.json"), "MPLBACKEND": "Agg", "PYTHONUNBUFFERED": "1",
            "PYTHONIOENCODING": "utf-8",
            "PYTHONPATH": os.pathsep.join(filter(None, [str(self.shim), env.get("PYTHONPATH", "")])),
        })
        kwargs: dict = {}
        if sys.platform == "win32":
            kwargs["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP | getattr(subprocess, "CREATE_NO_WINDOW", 0)
        else:
            kwargs["start_new_session"] = True
        try:
            run.process = subprocess.Popen(  # noqa: S603 - the user's own script, started on their request
                [self.settings.python, "-u", "-m", "basilisk_mcp.dash.launch", str(script)],
                cwd=str(script.parent), env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace", bufsize=1, **kwargs)
        except OSError as exc:
            run.add({"t": "log", "text": f"Could not start {self.settings.python}: {exc}", "level": "error"})
            self._finish(run, None)
            return run
        run.status = "running"
        self._save(run)
        threading.Thread(target=self._pump, args=(run,), daemon=True, name=f"run-{run_id}").start()
        return run

    def _pump(self, run: Run) -> None:
        process = run.process
        assert process is not None and process.stdout is not None
        for line in process.stdout:
            line = line.rstrip("\r\n")
            if line.startswith(dash_module.SENTINEL):
                try:
                    event = json.loads(line[len(dash_module.SENTINEL):])
                except ValueError:
                    continue
                if not isinstance(event, dict) or not isinstance(event.get("t"), str):
                    continue
                if event["t"] == "paused":
                    run.status = "paused"
                elif event["t"] == "resumed":
                    run.status = "running"
                run.add(event)
            else:
                run.add({"t": "log", "text": ANSI.sub("", line.rsplit("\r", 1)[-1])[:MAX_LOG_LINE]})
        self._finish(run, process.wait())

    def _finish(self, run: Run, code: int | None) -> None:
        run.exit_code = code
        run.ended = time.time()
        run.status = "stopped" if run.stop_requested else "ok" if code == 0 else "failed"
        run.add({"t": "exit", "code": code, "status": run.status, "seconds": round(run.ended - run.started, 2)})
        if run._log is not None:
            run._log.close()
            run._log = None
        self._save(run)

    def _save(self, run: Run) -> None:
        info = run.summary()
        info["script_path"] = str(run.script)
        (run.folder / "run.json").write_text(json.dumps(info), encoding="utf-8")

    def control(self, run: Run, action: str, params: dict | None) -> None:
        if run.status not in ("running", "paused", "starting"):
            raise ApiError(409, "This run is not in progress.")
        if action == "pause":
            run.write_control("pause", params)
        elif action in ("resume", "apply"):
            run.write_control("run", params)
        elif action == "stop":
            run.stop_requested = True
            run.write_control("stop", params)
            threading.Thread(target=self._ensure_stopped, args=(run,), daemon=True).start()
        else:
            raise ApiError(400, f"Unknown action {action!r}.")

    @staticmethod
    def _ensure_stopped(run: Run) -> None:
        process = run.process
        if process is None:
            return
        for wait, kill in ((2.5, False), (3.0, True)):
            try:
                process.wait(wait)
                return
            except subprocess.TimeoutExpired:
                (process.kill if kill else process.terminate)()

    def vizard_file(self, run: Run) -> Path | None:
        """The newest Vizard recording of a run. ``saveFile`` is often the script itself (``saveFile=__file__``),
        for which Basilisk writes ``_VizFiles/<script>_UnityViz.bin``: only ``.bin`` files count."""
        for event in reversed(self._events_of(run)):
            if event.get("t") == "vizard":
                base = Path(str(event.get("file", "")))
                candidates = [p for p in (base, base.with_suffix(".bin"), Path(str(base) + ".bin"),
                                          base.parent / "_VizFiles" / (base.stem + "_UnityViz.bin"))
                              if p.suffix.lower() == ".bin" and p.is_file()]
                if candidates:
                    return max(candidates, key=lambda p: p.stat().st_mtime)
        candidates = [*run.folder.glob("*.bin"), *(run.script.parent / "_VizFiles").glob("*.bin")]
        fresh = [p for p in candidates if p.stat().st_mtime >= run.started - 1]
        return max(fresh, key=lambda p: p.stat().st_mtime) if fresh else None


class OrbitReview:
    """One Orbit Review server for all runs of this dashboard, started on first use."""

    def __init__(self, manager: RunManager):
        self.manager = manager
        self.history = History(manager.settings.data_dir)
        self.server: Local | None = None
        self.lock = threading.Lock()

    def open(self, run: Run) -> str:
        if run.status in ("starting", "running", "paused"):
            raise ApiError(409, "This run is still in progress. Open it in Orbit Review when it has finished.")
        with self.lock:
            self._check(run)
            if self.server is None:
                self.server = Local(self.history)
                self.server.begin()
            return self.server.url(f"dashboard/{run.id}")

    def close(self) -> None:
        with self.lock:
            if self.server is not None:
                self.server.shutdown()
                self.server.server_close()
                self.server = None

    def _check(self, run: Run) -> None:
        """Raise an ApiError unless Orbit Review can read the run folder."""
        too_large = ApiError(413, f"This recording is over Orbit Review's limit of {LIMIT // 1024**2} MiB. Record "
                                  "less (a larger sample_s in watch(...) or a shorter run) and run again.")
        try:
            self.history.folder(f"dashboard/{run.id}")
        except ValueError as exc:
            if "size" in str(exc):
                raise too_large from exc
            self._import_vizard(run, too_large)
        log = run.folder / "events.jsonl"
        if log.is_file() and log.stat().st_size:
            with open(log, "rb") as handle:
                handle.seek(-1, os.SEEK_END)
                if handle.read(1) != b"\n":  # the viewer rejects a truncated last line
                    raise ApiError(409, "The dashboard was closed while this run was being recorded, so its data "
                                        "is incomplete. Run the script again to open it in Orbit Review.")

    def _import_vizard(self, run: Run, too_large: ApiError) -> None:
        """Copy a Vizard file that the script saved elsewhere: Orbit Review only reads the run folder."""
        source = self.manager.vizard_file(run)
        if source is None:
            raise ApiError(404, "This run has no position data for Orbit Review. Record it with "
                                'watch(sim, taskName, scObject.scStateOutMsg, ["r_BN_N", "v_BN_N"]) or save a Vizard '
                                "file with vizard(sim, taskName, scObject), both from basilisk_mcp.dash, and run again.")
        info = source.stat()
        if run.ended is None or not run.started - 1 <= info.st_mtime <= run.ended + 1:
            raise ApiError(409, f"The Vizard file {source} was not written by this run or has changed since. "
                                "Run the script again to open it in Orbit Review.")
        others = (run.folder / name for name in ("events.jsonl", "params.json"))
        if info.st_size + sum(p.stat().st_size for p in others if p.is_file()) > LIMIT:
            raise too_large
        temp = run.folder / "vizard.bin.tmp"
        shutil.copyfile(source, temp)
        os.replace(temp, run.folder / "vizard.bin")


# ---------------------------------------------------------------- web application


def create_app(settings: Settings, workspace_dir: Path, token: str | None = None,
               allowed_hosts: tuple[str, ...] = ("127.0.0.1", "localhost", "[::1]")) -> Starlette:
    token = token or secrets.token_urlsafe(24)
    workspace = Workspace(workspace_dir)
    manager = RunManager(settings, workspace)
    fetcher = examples.ExampleFetcher(workspace.root / examples.FOLDER, settings.python)
    review = OrbitReview(manager)

    @asynccontextmanager
    async def lifespan(_app: Starlette):
        try:
            yield
        finally:
            review.close()

    def guard(request: Request) -> None:
        host = (request.headers.get("host") or "").rsplit(":", 1)[0] if allowed_hosts else ""
        if allowed_hosts and host not in allowed_hosts:
            raise ApiError(403, "Unexpected Host header.")
        supplied = request.headers.get("x-dash-token") or request.query_params.get("token") or ""
        if not secrets.compare_digest(supplied, token):
            raise ApiError(401, "Missing or wrong token. Open the dashboard with the URL printed at start-up.")

    def api(handler):
        async def wrapped(request: Request) -> Response:
            try:
                guard(request)
                return await handler(request)
            except ApiError as exc:
                return JSONResponse({"error": exc.message}, status_code=exc.status)
            except BskMcpError as exc:
                return JSONResponse({"error": str(exc)}, status_code=400)
        return wrapped

    async def body(request: Request) -> dict:
        try:
            data = await request.json()
        except ValueError as exc:
            raise ApiError(400, "Invalid JSON body.") from exc
        if not isinstance(data, dict):
            raise ApiError(400, "Invalid JSON body.")
        return data

    async def index(request: Request) -> Response:
        return HTMLResponse((STATIC / "index.html").read_text(encoding="utf-8"),
                            headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})

    async def state(request: Request) -> Response:
        active = manager.active()
        return JSONResponse({
            "version": __version__, "workspace": str(workspace.root), "python": settings.python,
            "files": workspace.listing(),
            "runs": [manager.runs[r].summary() for r in reversed(manager.order[-50:])],
            "active": active.id if active else None,
            "vizard": str(vizard.find_vizard(settings) or ""),
            "examples": fetcher.status(),
        })

    async def file_get(request: Request) -> Response:
        relative = request.query_params.get("path", "")
        content = workspace.read(relative)
        params = scan_params(content) if relative.endswith(".py") else []
        return JSONResponse({"path": relative, "content": content, "params": params,
                             "editable": Path(relative).suffix.lower() in EDITABLE})

    async def file_put(request: Request) -> Response:
        data = await body(request)
        content = data.get("content")
        if not isinstance(content, str):
            raise ApiError(400, "Missing content.")
        relative = str(data.get("path", ""))
        if data.get("create") and workspace.resolve(relative).exists():
            raise ApiError(409, f"{relative} already exists.")
        workspace.write(relative, content)
        return JSONResponse({"saved": relative, "params": scan_params(content) if relative.endswith(".py") else []})

    async def run_start(request: Request) -> Response:
        data = await body(request)
        params = data.get("params") or {}
        if not isinstance(params, dict):
            raise ApiError(400, "params must be an object.")
        run = manager.start(str(data.get("path", "")), params)
        return JSONResponse(run.summary())

    async def run_control(request: Request) -> Response:
        data = await body(request)
        run = manager.get(request.path_params["run_id"])
        params = data.get("params")
        manager.control(run, str(data.get("action", "")), params if isinstance(params, dict) else None)
        return JSONResponse(run.summary())

    async def run_events(request: Request) -> Response:
        run = manager.get(request.path_params["run_id"])
        try:
            start = max(0, int(request.query_params.get("from", "0")))
        except ValueError as exc:
            raise ApiError(400, "from must be a number.") from exc
        events = manager._events_of(run)
        return JSONResponse({"run": run.summary(), "events": events[start:start + 2000], "total": len(events)})

    async def run_file(request: Request) -> Response:
        run = manager.get(request.path_params["run_id"])
        name = request.path_params["name"]
        path = run.folder / name
        if Path(name).name != name or path.suffix.lower() not in (".png", ".csv", ".json") or not path.is_file():
            raise ApiError(404, "No such file in this run.")
        return FileResponse(path)

    async def run_csv(request: Request) -> Response:
        run = manager.get(request.path_params["run_id"])
        label = request.query_params.get("label", "")
        rows: list[str] = []
        header: list[str] | None = None
        for event in manager._events_of(run):
            if event.get("t") != "data" or event.get("label") != label:
                continue
            fields = event["fields"]
            if header is None:
                header = ["time_s"]
                for name, values in fields.items():
                    first = values[0] if values else 0.0
                    width = len(first) if isinstance(first, list) else 1
                    header += [name] if width == 1 else [f"{name}_{k + 1}" for k in range(width)]
                rows.append(",".join(header))
            for k, t in enumerate(event["time"]):
                cells = [repr(t)]
                for values in fields.values():
                    value = values[k]
                    cells += [repr(x) for x in value] if isinstance(value, list) else [repr(value)]
                rows.append(",".join(cells))
        if header is None:
            raise ApiError(404, "No recorded data with that label in this run.")
        return PlainTextResponse("\n".join(rows) + "\n", media_type="text/csv", headers={
            "Content-Disposition": f'attachment; filename="run{run.id}_{"".join(c for c in label if c.isalnum())}.csv"'})

    async def open_vizard(request: Request) -> Response:
        run = manager.get(request.path_params["run_id"])
        target = manager.vizard_file(run)
        if target is None:
            raise ApiError(404, "This run has no Vizard file: the script never calls "
                                "vizSupport.enableUnityVisualization. Add `vizard(sim, taskName, spacecraft)` "
                                "from basilisk_mcp.dash (or uncomment the script's own Vizard lines) and run again.")
        root = manager.root if manager.root in target.resolve().parents else workspace.root
        return JSONResponse(vizard.launch(replace(settings, data_dir=root), target))

    async def open_orbit_review(request: Request) -> Response:
        run = manager.get(request.path_params["run_id"])
        if request.url.hostname not in ("127.0.0.1", "localhost", "::1"):
            raise ApiError(409, "Orbit Review only opens on the computer that runs the dashboard. Open the dashboard "
                                "there at its 127.0.0.1 address and press the button again.")
        return JSONResponse({"url": await run_in_threadpool(review.open, run)})

    async def delta_v(request: Request) -> Response:
        data = await body(request)
        allowed = inspect.signature(deltav.budget).parameters
        unknown = sorted(set(data) - set(allowed))
        if unknown:
            raise ApiError(400, f"Unknown field(s): {', '.join(unknown)}. Allowed: {', '.join(allowed)}.")
        return JSONResponse(deltav.budget(**{"central_body": "earth", "maneuvers": [], **data}))

    async def examples_status(request: Request) -> Response:
        return JSONResponse(fetcher.status())

    async def examples_install(request: Request) -> Response:
        data = await body(request)
        fetcher.start(str(data.get("source", "auto")))
        return JSONResponse(fetcher.status())

    routes = [
        Route("/", index),
        Route("/api/state", api(state)),
        Route("/api/file", api(file_get), methods=["GET"]),
        Route("/api/file", api(file_put), methods=["PUT"]),
        Route("/api/runs", api(run_start), methods=["POST"]),
        Route("/api/runs/{run_id}/control", api(run_control), methods=["POST"]),
        Route("/api/runs/{run_id}/events", api(run_events)),
        Route("/api/runs/{run_id}/files/{name}", api(run_file)),
        Route("/api/runs/{run_id}/data.csv", api(run_csv)),
        Route("/api/runs/{run_id}/vizard", api(open_vizard), methods=["POST"]),
        Route("/api/runs/{run_id}/orbit-review", api(open_orbit_review), methods=["POST"]),
        Route("/api/deltav", api(delta_v), methods=["POST"]),
        Route("/api/examples", api(examples_status), methods=["GET"]),
        Route("/api/examples", api(examples_install), methods=["POST"]),
    ]
    app = Starlette(routes=routes, lifespan=lifespan)
    app.state.token = token
    app.state.manager = manager
    app.state.review = review
    app.state.workspace = workspace
    return app


STARTER = '''"""Starter scenario: a spacecraft in low Earth orbit, wired to the dashboard.

Press Run. Change a value in the Parameters panel and press "Restart with these values".
"""
import numpy as np
from Basilisk.simulation import spacecraft
from Basilisk.utilities import SimulationBaseClass, macros, orbitalMotion, simIncludeGravBody

from basilisk_mcp.dash import environment, event, param, run, watch

EPOCH_UTC = "2026-12-25T02:00:00Z"  # UTC at simulation time 0
environment(EPOCH_UTC)  # gives Orbit Review a ground track, station passes and eclipses

altitude_km = param("altitude_km", 400.0, min=200, max=36000, description="circular orbit altitude")
inclination_deg = param("inclination_deg", 51.6, min=0, max=180)
orbits = param("orbits", 2.0, min=0.1, max=50, description="how many orbits to simulate")
dt_s = param("dt_s", 10.0, min=0.1, max=120, description="integration step")

sim = SimulationBaseClass.SimBaseClass()
process = sim.CreateNewProcess("dynamics")
process.addTask(sim.CreateNewTask("dynTask", macros.sec2nano(dt_s)))

sc = spacecraft.Spacecraft()
sc.ModelTag = "spacecraft"
sim.AddModelToTask("dynTask", sc)

gravity = simIncludeGravBody.gravBodyFactory()
earth = gravity.createEarth()
earth.isCentralBody = True
gravity.addBodiesTo(sc)

elements = orbitalMotion.ClassicElements()
elements.a = earth.radEquator + altitude_km * 1000.0
elements.e = 0.0005
elements.i = inclination_deg * macros.D2R
elements.Omega = 30.0 * macros.D2R
elements.omega = 0.0
elements.f = 0.0
r_N, v_N = orbitalMotion.elem2rv(earth.mu, elements)
sc.hub.r_CN_NInit = r_N
sc.hub.v_CN_NInit = v_N

recorder = watch(sim, "dynTask", sc.scStateOutMsg, ["r_BN_N", "v_BN_N"], label="spacecraft")

period_s = 2.0 * np.pi * np.sqrt(elements.a**3 / earth.mu)
sim.InitializeSimulation()
for k in range(1, int(orbits) + 1):
    event(f"orbit {k} complete", k * period_s)
run(sim, orbits * period_s)

radius_km = np.linalg.norm(recorder.r_BN_N, axis=1) / 1000.0
print(f"period {period_s / 60:.2f} min, altitude {radius_km.min() - earth.radEquator / 1000:.1f}"
      f" to {radius_km.max() - earth.radEquator / 1000:.1f} km")
'''


def ensure_starter(workspace_dir: Path) -> None:
    workspace_dir.mkdir(parents=True, exist_ok=True)
    if not any(workspace_dir.glob("*.py")):
        (workspace_dir / "starter_orbit.py").write_text(STARTER, encoding="utf-8", newline="\n")
        shutil.copyfile(Path(__file__).parent / "starter_hohmann.py", workspace_dir / "starter_hohmann.py")
