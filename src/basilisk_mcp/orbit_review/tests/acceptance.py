"""End-to-end tests, synthetic data only. No paid model calls."""

import json
import math
import os
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright

BASE = Path(__file__).resolve().parents[1]
BROWSER = os.getenv("ORBIT_TEST_BROWSER")
with sync_playwright() as pw, TemporaryDirectory() as temp:
    b = pw.chromium.launch(
        executable_path=BROWSER,
        channel="chrome" if sys.platform == "win32" and not BROWSER else None,
        headless=True,
        args=["--no-sandbox"],
    )
    p = b.new_page(viewport={"width": 1536, "height": 960})
    p.set_default_timeout(8000)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("console", lambda e: errors.append(e.text) if e.type == "error" else None)
    p.on("request", lambda r: errors.append("unexpected network") if r.url.startswith("http") else None)
    p.goto((BASE / "OrbitReview-Fleet.html").as_uri())
    p.wait_for_function("()=>document.getElementById('activeName').textContent==='ATLAS-01-01'")

    assert p.locator("html").get_attribute("lang") == "en"
    assert p.locator("#nav").inner_text().split() == ["Overview", "Attitude", "Ground", "Analysis", "Link", "Telemetry"]

    def check_language():
        text = p.locator("body").inner_text().replace("Würzburg", "")
        assert not any(ch in text for ch in "çğıöşüÇĞİÖŞÜ"), text

    def click(k):
        p.locator(f'[data-act="{k}"]:visible').first.click()

    def check(s):
        assert p.evaluate(s), s

    def export(k):
        with p.expect_download() as d:
            click(k)
        return d.value.path().read_bytes()

    check("mission.vehicles.length===144&&fleetState().visible.length>0&&opNow().down>0")
    check_language()
    if os.getenv("ORBIT_TEST_SCREENSHOT"):
        p.screenshot(path=os.environ["ORBIT_TEST_SCREENSHOT"])
    click("play")
    p.wait_for_function("()=>now().t>860")
    click("play")
    p.evaluate("seekTime(860)")
    click("tab:4")
    data = bytes(range(256)) * 18000
    p.set_input_files("#uplinkFile", {"name": "sensor.bin", "mimeType": "application/octet-stream", "buffer": data})
    p.wait_for_function("()=>ops.jobs.length===1")
    check("ops.jobs[0].finish>860")
    p.evaluate("seekTime(ops.jobs[0].finish)")
    click("return:1")
    p.evaluate("seekTime(ops.jobs[1].finish)")
    assert export("receive:2") == data
    p.evaluate("seekTime(860)")
    check("jobAmount(ops.jobs[1],860)===0")
    click("op:packet")
    p.evaluate("seekTime(ops.jobs[2].finish)")
    assert "down_mbps" in export("receive:3").decode().splitlines()[0]
    click("op:settings")
    p.locator("#lf_loss").fill("100")
    click("op:apply")
    check("ops.rows.at(-1).downTotal===0&&ops.jobs[0].finish===null")
    click("op:settings")
    p.locator("#lf_loss").fill("2")
    click("op:apply")
    click("tab:5")
    p.set_input_files(
        "#healthFile",
        {
            "name": "hk.csv",
            "mimeType": "text/csv",
            "buffer": b"t_s,temperature_c,battery_pct\n0,25,92\n600,37,69\n860,77,10\n1080,25,44\n",
        },
    )
    p.wait_for_function("()=>!!ops.external")
    p.evaluate("seekTime(860)")
    check('opNow().temp===77&&opNow().soc===10&&ops.alerts.some(a=>a.key==="soc")')
    assert len(export("op:csv").splitlines()) == 2882
    print(
        "PASS uplink, downlink byte equality, rewind, telemetry packaging, no bandwidth, sensor CSV and alarms",
        flush=True,
    )
    click("tab:1")
    p.set_input_files("#shape", BASE / "examples/Surveyor.obj")
    p.wait_for_function("()=>!!customShape")
    click("tab:2")
    p.locator("#space").click(position={"x": 380, "y": 350}, modifiers=["Shift"])
    check("station.name.startsWith('Map station')")
    click("tab:3")
    click("lab:1")
    p.locator("#nsamples").select_option("10000")
    click("simulate")
    assert json.loads(export("mcExport"))["N"] == 10000
    click("tab:0")
    click("fleet:manage")
    click("fleet:config")
    click("preset:3")
    click("fleet:build")
    check("mission.vehicles.length===1584")
    click("fleet:manage")
    p.locator("#rosterSearch").fill("ATLAS-72-22")
    click("watch:1583")
    click("follow:1583")
    check("vi===1583&&watch.has(1583)&&cam3.follow")
    click("fleet:add")
    p.locator("#satName").fill("NOVA-42")
    click("fleet:create")
    check("veh.name==='NOVA-42'&&mission.vehicles.length===1585&&Math.abs(now().h-600)<1e-6")
    click("fleet:manage")
    saved = export("fleet:save")
    click("close")
    click("import")
    click("sampleA")
    check("mission.vehicles.length===2&&!mission.shell")
    click("fleet:manage")
    p.set_input_files("#scenarioFile", {"name": "scenario.json", "mimeType": "application/json", "buffer": saved})
    p.wait_for_function("()=>veh.name==='NOVA-42'")
    check("mission.vehicles.length===1585")
    for m in range(6):
        p.evaluate("m=>setMode(m)", m)
        check_language()
    print(
        "PASS 1584-vehicle shell, watchlist, custom vehicle, roundtrip scenario, 10k Monte Carlo, OBJ, map station",
        flush=True,
    )
    click("fleet:manage")
    click("fleet:catalog")
    click("catalog:sample")
    p.wait_for_function("()=>!!mission.catalog")
    check("mission.historical&&veh.hasGeo&&!veh.hasAtt&&!veh.hasTrack&&!veh.hasSun")
    check("now().h>300&&now().h<600&&now().inc>50&&now().inc<53")
    for m in range(6):
        p.evaluate("m=>setMode(m)", m)
        check_language()
    click("tab:0")
    click("view:open")
    p.locator("#reference").select_option("inertial")
    click("view:apply")
    check("geoFrame==='inertial'")
    click("assistant")
    click("account:copy")
    code = p.locator("#challenge").input_value().split("Reply only with ")[1].split("|")[0]
    p.locator("#challengeReply").fill(code + "|144|60")
    click("account:check")
    assert "matched" in p.locator("#challengeResult").text_content()
    click("close")
    print(
        "PASS SGP4 historical fixture, UTC frame labels, no fabricated sensors, inertial camera, manual handshake UI",
        flush=True,
    )
    rows = [[7e6 * math.cos(t * 0.00108), 7e6 * math.sin(t * 0.00108), 0.0] for t in range(0, 6000, 20)]
    lines = [
        {"t": "env", "central_body": "earth", "epoch_utc": "2026-12-25T12:00:00Z"},
        {"t": "burn", "name": "<img src=x>", "time": 600, "dv_mps": 12.341},
        {"t": "data", "label": "sat", "time": list(range(0, 6000, 20)), "fields": {"r_BN_N": rows}},
    ]

    def load_events(events):
        body = "\n".join(json.dumps(e) for e in events).encode()
        p.evaluate("mission.previous=true")
        p.set_input_files("#loadA", {"name": "events.jsonl", "mimeType": "application/json", "buffer": body})
        p.wait_for_function("()=>!mission.previous&&veh.name==='sat'")

    load_events(lines)
    check("veh.geo&&veh.sun&&umbra.length>0&&covCache.area>0")
    assert "Computed · GMST rotation + analytic Sun" == p.locator("#sceneFlag").inner_text()
    assert "2026-12-25 12:00:00 UTC" in p.locator("#modeText").inner_text()
    assert "<img src=x> · 12.34 m/s" in p.locator("#phases").inner_text()
    click("settings")
    assert "not recorded telemetry" in p.locator("#modalContent").inner_text()
    click("close")
    for m in range(6):
        p.evaluate("m=>setMode(m)", m)
        check_language()
    load_events(lines[2:])
    check("!veh.geo&&!veh.sun&&$('sceneFlag').hidden&&!mission.env")
    print("PASS dashboard epoch: computed ground track and eclipses, labels, burn on timeline, no-epoch run", flush=True)
    for w, h in [(1280, 720), (1024, 768), (390, 840), (320, 740)]:
        p.set_viewport_size({"width": w, "height": h})
        for m in range(6):
            p.evaluate("m=>setMode(m)", m)
            check_language()
            check("document.body.scrollWidth<=innerWidth")
    print("PASS 320/390/1024/1280/1536 layouts, six workspaces", flush=True)
    assert not errors, errors
    b.close()
