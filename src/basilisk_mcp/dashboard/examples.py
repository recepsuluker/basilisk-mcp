"""Bring Basilisk's own example scenarios into the dashboard workspace.

The ``bsk`` wheel does not ship the ``examples`` folder of the Basilisk repository, so
it is copied from a local Basilisk source checkout when one exists, or downloaded from
GitHub (AVSLab/basilisk, ISC licence) for the installed Basilisk version.
"""

from __future__ import annotations

import json
import shutil
import subprocess
import threading
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

FOLDER = "basilisk-examples"
REPOSITORY = "AVSLab/basilisk"
#: Files larger than this (meshes, textures) are skipped when downloading.
MAX_DOWNLOAD_BYTES = 3_000_000
SKIP_SUFFIXES = {".psd", ".rst", ".svg"}
USER_AGENT = "basilisk-mcp-dashboard"


def local_sources() -> list[Path]:
    home = Path.home()
    candidates = [home / "basilisk" / "examples", home / "Basilisk" / "examples",
                  home / "Documents" / "basilisk" / "examples", home / "git" / "basilisk" / "examples"]
    return [p for p in candidates if (p / "scenarioBasicOrbit.py").is_file()]


def installed_version(python: str) -> str | None:
    try:
        out = subprocess.run([python, "-c", "from Basilisk import __version__ as v; print(v)"],  # noqa: S603
                             capture_output=True, text=True, timeout=120, check=False)
    except (OSError, subprocess.TimeoutExpired):
        return None
    lines = out.stdout.strip().splitlines()
    return lines[-1].strip() if out.returncode == 0 and lines else None


def find_python() -> str | None:
    """An interpreter with Basilisk in the usual place of a source build: ``~/basilisk/.venv``."""
    folder = Path.home() / "basilisk"
    for name in (".venv", "venv"):
        for relative in ("Scripts/python.exe", "bin/python"):
            python = folder / name / relative
            if python.is_file() and installed_version(str(python)):
                return str(python)
    return None


def _get(url: str, timeout: float = 30.0) -> bytes:
    if not url.startswith("https://"):
        raise ValueError("only https downloads are allowed")
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})  # noqa: S310 - https only
    with urllib.request.urlopen(request, timeout=timeout) as response:  # noqa: S310
        return response.read()


class ExampleFetcher:
    def __init__(self, target: Path, python: str):
        self.target = target
        self.python = python
        self.lock = threading.Lock()
        self.state = "idle"
        self.message = ""
        self.done = 0
        self.total = 0
        self.thread: threading.Thread | None = None

    def installed(self) -> bool:
        return (self.target / "scenarioBasicOrbit.py").is_file()

    def status(self) -> dict:
        count = len(list(self.target.glob("scenario*.py"))) if self.target.is_dir() else 0
        return {"folder": FOLDER, "installed": self.installed(), "scenarios": count, "state": self.state,
                "message": self.message, "done": self.done, "total": self.total,
                "local_source": str(local_sources()[0]) if local_sources() else ""}

    def start(self, source: str = "auto") -> None:
        with self.lock:
            if self.thread is not None and self.thread.is_alive():
                return
            self.state, self.message, self.done, self.total = "working", "Starting…", 0, 0
            self.thread = threading.Thread(target=self._work, args=(source,), daemon=True, name="examples")
            self.thread.start()

    def _work(self, source: str) -> None:
        try:
            local = local_sources()
            if source in ("auto", "local") and local:
                self._copy(local[0])
            elif source == "local":
                raise RuntimeError("No local Basilisk source checkout with an examples folder was found.")
            else:
                self._download()
            self.state = "done"
        except Exception as exc:  # noqa: BLE001 - reported to the user
            self.state = "error"
            self.message = f"{exc}"

    def _copy(self, source: Path) -> None:
        self.message = f"Copying from {source}"
        shutil.copytree(source, self.target, dirs_exist_ok=True,
                        ignore=shutil.ignore_patterns("__pycache__", "_VizFiles", "*.pyc", "*.psd", "_Documentation"))
        self.message = f"Copied from {source}"

    def _download(self) -> None:
        version = installed_version(self.python)
        refs = ([f"v{version}", version] if version else []) + ["develop"]
        tree = None
        ref = ""
        last_error = ""
        for ref in refs:
            try:
                tree = json.loads(_get(f"https://api.github.com/repos/{REPOSITORY}/git/trees/{ref}?recursive=1"))
                break
            except (urllib.error.URLError, ValueError, OSError) as exc:
                last_error = str(exc)
        if not tree or "tree" not in tree:
            raise RuntimeError(f"Could not list the Basilisk examples on GitHub ({last_error}). "
                               f"Clone https://github.com/{REPOSITORY} and copy its examples folder into "
                               f"{self.target}.")
        files = [e for e in tree["tree"] if e.get("type") == "blob" and e["path"].startswith("examples/")
                 and e.get("size", 0) <= MAX_DOWNLOAD_BYTES and Path(e["path"]).suffix.lower() not in SKIP_SUFFIXES]
        self.total = len(files)
        self.message = f"Downloading {self.total} files of Basilisk {ref}"

        def fetch(entry: dict) -> None:
            relative = entry["path"][len("examples/"):]
            if ".." in Path(relative).parts:
                return
            destination = self.target / relative
            destination.parent.mkdir(parents=True, exist_ok=True)
            destination.write_bytes(_get(f"https://raw.githubusercontent.com/{REPOSITORY}/{ref}/{entry['path']}"))
            with self.lock:
                self.done += 1

        self.target.mkdir(parents=True, exist_ok=True)
        with ThreadPoolExecutor(max_workers=8) as pool:
            list(pool.map(fetch, files))
        self.message = f"Downloaded {self.done} files of Basilisk {ref}"
