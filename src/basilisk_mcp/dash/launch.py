"""Run a user script for the dashboard: ``python -m basilisk_mcp.dash.launch script.py``.

Runs the script as ``__main__`` from its own folder, exactly as ``python script.py``
would, with one addition: matplotlib figures are saved into the run folder instead of
opening windows, so unmodified Basilisk example scenarios show their plots in the dashboard.
"""

from __future__ import annotations

import os
import runpy
import sys
import traceback
from pathlib import Path

from . import _emit, run_dir

_saved = 0


def _save_figures(*_args, **_kwargs) -> None:
    global _saved
    try:
        import matplotlib.pyplot as plt
    except ImportError:
        return
    folder = run_dir() or Path.cwd()
    for number in plt.get_fignums():
        figure = plt.figure(number)
        _saved += 1
        name = f"figure_{_saved:02d}.png"
        figure.savefig(folder / name, dpi=110, bbox_inches="tight")
        title = figure.get_label() or (figure.axes[0].get_title() if figure.axes else "") or f"Figure {number}"
        _emit("figure", file=name, title=str(title))
    plt.close("all")


def _patch_matplotlib() -> None:
    os.environ.setdefault("MPLBACKEND", "Agg")
    try:
        import matplotlib
        matplotlib.use("Agg", force=True)
        import matplotlib.pyplot as plt
    except ImportError:
        return
    plt.show = _save_figures


def main(argv: list[str] | None = None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    if not argv:
        print("usage: python -m basilisk_mcp.dash.launch script.py [args...]", file=sys.stderr)
        return 2
    script = Path(argv[0]).resolve()
    _patch_matplotlib()
    sys.argv = [str(script), *argv[1:]]
    sys.path.insert(0, str(script.parent))
    os.chdir(script.parent)
    _emit("started", script=script.name)
    try:
        runpy.run_path(str(script), run_name="__main__")
    except SystemExit:
        raise
    except BaseException as exc:  # noqa: BLE001 - show the user's traceback without the launcher's own frames
        sys.stdout.flush()
        frames = [f for f in traceback.extract_tb(exc.__traceback__)
                  if "runpy" not in f.filename and Path(f.filename).resolve() != Path(__file__).resolve()]
        sys.stderr.write("Traceback (most recent call last):\n" + "".join(traceback.format_list(frames))
                         + "".join(traceback.format_exception_only(type(exc), exc)))
        return 1
    finally:
        _save_figures()
    return 0


if __name__ == "__main__":
    sys.exit(main())
