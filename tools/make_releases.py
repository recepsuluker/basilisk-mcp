"""Create the GitHub releases that CHANGELOG.md describes and GitHub does not have yet.

Each dated version (``## 0.5.0 — 2026-11-29``) becomes a release with that section as its text, on its tag or, without
one, on the commit that added the heading. GitHub Actions may not tag a commit with other workflow files than ``main``
has, so versions older than the last change to a workflow need their tag pushed first. Existing releases are never changed. Without ``--publish`` it only prints what it would do.
Run by hand with .github/workflows/releases.yml; needs the ``gh`` command and the full git history.
"""

import argparse
import re
import subprocess
from pathlib import Path

HEADING = re.compile(r"^## (\d+\.\d+\.\d+) — (\d{4}-\d{2}-\d{2})$", re.MULTILINE)


def output(*command: str) -> str:
    done = subprocess.run(command, capture_output=True, text=True, encoding="utf-8")
    if done.returncode:
        raise SystemExit(f"{' '.join(command[:4])} failed: {done.stderr.strip()}")
    return done.stdout.strip()


def versions(changelog: str) -> list[tuple[str, str, str]]:
    """(version, date, text) of every dated section, newest first."""
    parts = re.split(r"^(?=## )", changelog, flags=re.MULTILINE)
    found = [(HEADING.match(part), part) for part in parts]
    return [(match[1], match[2], part[match.end():].strip()) for match, part in found if match]


def commit_of(version: str, date: str) -> str:
    """The commit that wrote the heading of a version."""
    commits = output("git", "log", "--reverse", "--format=%H", f"-S## {version} — {date}", "--", "CHANGELOG.md")
    if not commits:
        raise SystemExit(f"No commit added the heading of {version}. Is this a shallow clone?")
    return commits.splitlines()[0]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--publish", action="store_true", help="create the releases instead of listing them")
    publish = parser.parse_args().publish
    existing = set(output("gh", "api", "--paginate", "repos/{owner}/{repo}/releases", "--jq", ".[].tag_name").split())
    tags = set(output("git", "tag").split())
    listed = versions(Path("CHANGELOG.md").read_text(encoding="utf-8"))
    for version, date, text in reversed(listed):
        tag = f"v{version}"
        if tag in existing:
            print(f"{tag}: already on GitHub")
            continue
        commit = tag if tag in tags else commit_of(version, date)
        print(f"{tag}: {'creating' if publish else 'would create'} on {commit if commit == tag else commit[:7]} ({date})")
        if publish:
            output("gh", "release", "create", tag, *([] if commit == tag else ["--target", commit]), "--title", f"basilisk-mcp {version}",
                   "--notes", f"Version of {date}.\n\n{text}", f"--latest={str(version == listed[0][0]).lower()}")


if __name__ == "__main__":
    main()
