"""Run a user script for the dashboard: ``python -m basilisk_mcp.dash.launch script.py``.

Runs the script as ``__main__`` from its own folder, exactly as ``python script.py``
would, with two additions: matplotlib figures are saved into the run folder instead of
opening windows, and every simulation with a spacecraft is recorded for Vizard, so unmodified
Basilisk scenarios show their plots in the dashboard and open in Vizard.
"""

from __future__ import annotations

import importlib.abc
import importlib.util
import os
import runpy
import sys
import traceback
from pathlib import Path

from . import _emit, _horizon, run_dir

_saved = 0
#: Frames in an automatic Vizard recording; the frame period is stretched to stay near it.
MAX_FRAMES = 10_000
#: Automatic recordings per script: a parameter sweep can build hundreds of simulations.
MAX_RECORDINGS = 5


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


class _AfterImport(importlib.abc.MetaPathFinder):
    """Call ``hooks[name](module)`` right after the script imports module ``name``.

    Importing Basilisk ahead of the script would change its plots: some Basilisk modules set
    matplotlib styles when they load.
    """

    def __init__(self, hooks: dict) -> None:
        self.hooks = hooks

    def find_spec(self, name, path=None, target=None):
        hook = self.hooks.pop(name, None)
        if hook is None:
            return None
        spec = importlib.util.find_spec(name)
        if spec is None or spec.loader is None:
            return None
        execute = spec.loader.exec_module

        def exec_module(module) -> None:
            execute(module)
            hook(module)

        spec.loader.exec_module = exec_module
        return spec


class _VizardRecorder:
    """Record every simulation with a spacecraft for Vizard; the script itself is not changed.

    Most Basilisk scenarios call ``enableUnityVisualization`` but leave ``saveFile`` commented
    out, others never call it. Either way the file goes into the run folder. Calls that already
    save a file or stream live to Vizard are left alone.
    """

    def __init__(self, folder: Path) -> None:
        self.folder = folder
        self.process = os.getpid()
        self.count = 0
        self.recorded: list[tuple] = []  # (simulation, process, task, period of the spacecraft task [ns])

    def available(self) -> bool:
        """False in worker processes and once a parameter sweep has produced enough recordings."""
        return self.count < MAX_RECORDINGS and os.getpid() == self.process

    def patch_vizard(self, viz_support) -> None:
        original = viz_support.enableUnityVisualization

        def enable(*args, **kwargs):
            streaming = kwargs.get("liveStream") or kwargs.get("broadcastStream")
            if kwargs.get("saveFile") is not None:
                _emit("vizard", file=str(Path(str(kwargs["saveFile"])).resolve()))
            elif not streaming and getattr(viz_support, "vizFound", True) and self.available():
                self.count += 1
                target = self.folder / ("vizard.bin" if self.count == 1 else f"vizard_{self.count}.bin")
                kwargs["saveFile"] = str(target)
                _emit("vizard", file=str(target))
            return original(*args, **kwargs)

        viz_support.enableUnityVisualization = enable

    def patch_simulation(self, simulation_base_class) -> None:
        base = simulation_base_class.SimBaseClass
        initialize, configure = base.InitializeSimulation, base.ConfigureStopTime

        def initialize_simulation(sim, *args, **kwargs):
            if self.available() and not hasattr(sim, "vizMessenger") and not sim.simulationInitialized:
                self.record(sim)
            return initialize(sim, *args, **kwargs)

        def configure_stop_time(sim, stop_ns, *args, **kwargs):
            self.stretch(sim, stop_ns)
            return configure(sim, stop_ns, *args, **kwargs)

        base.InitializeSimulation = initialize_simulation
        base.ConfigureStopTime = configure_stop_time
        _horizon.append(lambda sim, stop_time_s: self.stretch(sim, stop_time_s * 1e9))

    def record(self, sim) -> None:
        """Add a recorder just before initialization, in a process and task of its own after all others,
        so the order and timing of the script's modules stay the same. If that fails, the run goes on."""
        task = None
        try:
            spacecraft = sys.modules.get("Basilisk.simulation.spacecraft")
            if spacecraft is None:
                return
            found, periods = [], []
            for existing in sim.TaskList:
                crafts = [m for m in existing.TaskModels if isinstance(m, spacecraft.Spacecraft)]
                found += crafts
                periods += [existing.TaskData.TaskPeriod] * bool(crafts)
            if not found or min(periods) <= 0:
                return
            viz_support = self.import_vizard()
            from Basilisk.utilities import simulationArchTypes
            if not getattr(viz_support, "vizFound", True):
                return
            task = simulationArchTypes.TaskBaseClass("dashboardVizard", min(periods), 0)
            sim.TaskList.append(task)
            viz_support.enableUnityVisualization(sim, task.Name, found)
        except Exception as exc:  # noqa: BLE001 - a recording must never break the user's run
            if task in sim.TaskList:
                sim.TaskList.remove(task)
            sim.__dict__.pop("vizMessenger", None)
            print(f"Note: this run could not be recorded for Vizard ({exc}).", file=sys.stderr)
            return
        # Default priority: created last, it runs last. (Basilisk loops forever on priorities below -1.)
        process = sim.CreateNewProcess("dashboardVizard")
        process.addTask(task)
        self.recorded.append((sim, process, task, min(periods)))

    @staticmethod
    def import_vizard():
        """Import vizSupport without letting it change the script's plot style."""
        plotting = sys.modules.get("matplotlib")
        style = plotting.rcParams.copy() if plotting else None
        from Basilisk.utilities import vizSupport
        if style is not None:
            plotting.rcParams.update(style)
        return vizSupport

    def stretch(self, sim, stop_ns) -> None:
        """Lengthen the frame period of a long run so that its file keeps to about MAX_FRAMES frames."""
        for recorded, process, task, period in self.recorded:
            if recorded is sim:
                steps = max(1, -(-int(stop_ns) // (period * MAX_FRAMES)))
                if steps * period > task.TaskData.TaskPeriod:
                    process.updateTaskPeriod(task.Name, steps * period)


def _patch_basilisk() -> None:
    folder = run_dir()
    if folder is None or os.environ.get("BSK_DASH_VIZARD", "1") != "1":
        return
    recorder = _VizardRecorder(folder)
    sys.meta_path.insert(0, _AfterImport({
        "Basilisk.utilities.vizSupport": recorder.patch_vizard,
        "Basilisk.utilities.SimulationBaseClass": recorder.patch_simulation,
    }))


def main(argv: list[str] | None = None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    if not argv:
        print("usage: python -m basilisk_mcp.dash.launch script.py [args...]", file=sys.stderr)
        return 2
    script = Path(argv[0]).resolve()
    _patch_matplotlib()
    _patch_basilisk()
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
