# Contributing

Thanks for helping! Issues and pull requests are welcome.

## Development setup

```bash
git clone https://github.com/recepsuluker/basilisk-mcp.git
cd basilisk-mcp
python -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
pytest
ruff check src tests tools examples
```

Tests that need Basilisk are skipped automatically when `bsk` is not installed.

### Orbit Review tests

`pytest` only smoke-tests Orbit Review. Its own tests also need Node.js 22+ and Playwright with Chromium;
CI runs the same commands:

```bash
pip install playwright && python -m playwright install chromium
cd src/basilisk_mcp/orbit_review
python -B build.py    # writes OrbitReview-Fleet.html, used by acceptance.py
node tests/records.cjs examples/sample
python -B tests/bridge.py
python -B tests/acceptance.py
```

Rerun `build.py` after changing anything in `src/`. To use an installed browser instead of Playwright's
Chromium, set `ORBIT_TEST_BROWSER` to its executable, e.g. `ORBIT_TEST_BROWSER=/usr/bin/google-chrome`.

## Adding a module type

1. Add a `ModuleType` to `src/basilisk_mcp/registry.py`: unit-explicit parameter names, bounds, ports
   with their Basilisk message types, a priority consistent with Basilisk's execution order.
2. Add its code generation branch and port attribute names to `src/basilisk_mcp/codegen.py`.
3. Add any new message type and its recordable variables to `MESSAGE_TYPES`.
4. Add tests: parameter validation, a generated-script test, and, if possible, a comparison against an
   official Basilisk example in `tests/test_reference_scenarios.py`.
5. Regenerate the catalog docs: `python tools/gen_docs.py`.

## Conventions

The project follows the spirit of Basilisk's own guidelines:

* SI units, with the unit in every physical parameter name and a `# [unit]` comment on physical literals
  in generated code.
* Basilisk frame suffixes (`_B`, `_N`, `_R`) and MRP attitudes.
* Never add a tool that executes client-supplied code or accepts file paths. Read `SECURITY.md` first.
* Error messages say what was wrong and what a valid call looks like.

## Reference data

`tests/data/reference.json` is generated from the unmodified official Basilisk examples:

```bash
git clone --depth 1 https://github.com/AVSLab/basilisk.git /tmp/basilisk
python tools/generate_reference.py /tmp/basilisk
```

## Releasing a version

1. Set the version in `pyproject.toml` and `src/basilisk_mcp/__init__.py`, and give its section in `CHANGELOG.md` a date:
   `## 0.8.0 — 2027-01-31`. Add a line to the version history in `README.md`.
2. Push to `main` and wait for the checks.
3. On GitHub open *Actions → Releases → Run workflow*. It creates the release with the text of the changelog. To see
   what it would do, run `python tools/make_releases.py`.
4. Build and upload to PyPI: `python -m build`, then `twine upload dist/*`.
