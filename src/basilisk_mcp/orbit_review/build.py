from base64 import b64encode
from pathlib import Path

base = Path(__file__).resolve().parent
src = base / "src"


def render_page():
    def read(name):
        return (src / name).read_text(encoding="utf-8-sig")

    js = (
        (base / "vendor/satellite.min.js").read_text(encoding="utf8")
        + "\n"
        + "\n".join(
            read(n + ".js")
            for n in (
                "math",
                "mission",
                "readers",
                "graphics",
                "views",
                "studio",
                "lab",
                "actions",
                "fleet",
                "catalog",
                "operations",
                "integrate",
            )
        )
    )
    js = js.replace("prepare().then(start)", "Promise.resolve().then(()=>prepare()).then(start)")
    data = {
        "CSS": read("app.css") + read("fleet.css"),
        "GEOM": read("map.json"),
        "APP": js,
        "NOTICE": (base / "NOTICE.txt").read_text(encoding="utf8"),
        "EARTH": b64encode((src / "earth.jpg").read_bytes()).decode("ascii"),
    }
    page = read("app.html")
    for k, t in data.items():
        page = page.replace("@@" + k + "@@", t)
    assert "@@" not in page and "</script>" not in js
    return page


def build(output=None):
    target = Path(output) if output is not None else base / "OrbitReview-Fleet.html"
    target.write_text(render_page(), encoding="utf8", newline="\n")
    return target


if __name__ == "__main__":
    build()
