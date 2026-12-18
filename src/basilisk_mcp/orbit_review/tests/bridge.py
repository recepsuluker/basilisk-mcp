"""Offline tests. No browsers, external APIs or personal settings touched."""

import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import ProxyHandler, Request, build_opener

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import review  # noqa: E402 - standalone tests load the sibling launcher


class ReviewTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.path = self.root / "sessions/s01234567/runs/r001"
        self.path.mkdir(parents=True)
        (self.path / "summary.json").write_text('{"x":2,"local_path":"omitted"}')
        (self.path / "spec.json").write_text('{"duration_s":20}')
        (self.path / "vizard.bin").write_bytes(b"example only")
        (self.path / "other.json").write_text('{"no":1}')
        self.data = review.History(self.root)
        self.runid = "s01234567/r001"

    def test_local(self):
        with review.Local(self.data) as app:
            app.begin()
            try:
                origin = "http://" + app.host
                client = build_opener(ProxyHandler({}))

                def send(action, token=app.token, origin_header=origin, **args):
                    req = Request(  # noqa: S310 - test uses an ephemeral loopback server
                        origin + "/review",
                        json.dumps(dict(action=action, **args)).encode(),
                        {"Origin": origin_header, "X-Review": token, "Content-Type": "application/json"},
                    )
                    with client.open(req, timeout=5) as r:
                        return r.read()

                self.assertEqual(json.loads(send("list"))["runs"][0]["id"], self.runid)
                self.assertEqual(send("file", run=self.runid, name="vizard.bin"), b"example only")
                self.assertNotIn("local_path", self.data.parameters(self.runid)["summary.json"])
                for params, code in [
                    ({"token": "bad"}, 403),
                    ({"origin_header": "https://example.com"}, 403),
                    ({"name": "other.json", "run": self.runid}, 400),
                    ({"name": "spec.json", "run": "../../root"}, 400),
                ]:
                    with self.assertRaises(HTTPError) as ex:
                        send("file", **params)
                    self.assertEqual(ex.exception.code, code)
                self.assertNotIn(app.token, client.open(app.url()).read().decode("utf8"))
                app.mcp_active = True
                send("publish", evidence={"source": "synthetic", "fleet_size": 144, "frame": 1})
                self.assertEqual(app.snapshot["fleet_size"], 144)
                send("forget")
                self.assertIsNone(app.snapshot)
            finally:
                app.shutdown()

    def test_provider_adapters(self):
        with patch.dict(
            os.environ,
            {
                "OPENAI_API_KEY": "test1",
                "ANTHROPIC_API_KEY": "test2",
                "ORBIT_OPENAI_MODEL": "test-openai",
                "ORBIT_CLAUDE_MODEL": "test-claude",
            },
            clear=True,
        ):
            for key in ["openai", "claude"]:
                request = dict(
                    question="Inspect", provider=key, evidence=dict(source="import", frame=14, unknown="private string")
                )
                with self.assertRaises(ValueError):
                    review.ask(request, lambda *args, **kw: self.fail("No consent"))
                request["confirm"] = review.providers()[key]["model"]

                def mock(req, timeout, key=key):
                    self.assertNotIn(b"private string", req.data)
                    data = json.loads(req.data)
                    if key == "openai":
                        self.assertFalse(data["store"])
                        self.assertEqual(req.full_url, "https://api.openai.com/v1/responses")
                        return io.BytesIO(
                            b'{"output":[{"type":"message","content":[{"type":"output_text","text":"ok"}]}]}'
                        )
                    self.assertEqual(req.full_url, "https://api.anthropic.com/v1/messages")
                    return io.BytesIO(b'{"content":[{"type":"text","text":"ok"}]}')

                self.assertEqual(review.ask(request, mock)["text"], "ok")
            with self.assertRaises(ValueError):
                review.safe_data({"source": "synthetic", "frame": "unexpected"})

    def test_probe(self):
        import re

        with patch.dict(
            os.environ,
            {
                "OPENAI_API_KEY": "test",
                "ANTHROPIC_API_KEY": "test",
                "ORBIT_OPENAI_MODEL": "test-openai",
                "ORBIT_CLAUDE_MODEL": "test-claude",
            },
            clear=True,
        ):
            for provider in ("openai", "claude"):

                def response(req, timeout, provider=provider):
                    code = re.search(r"OR-[0-9a-f]{12}", req.data.decode()).group()
                    block = {"type": "output_text" if provider == "openai" else "text", "text": code}
                    body = (
                        {"output": [{"type": "message", "content": [block]}]}
                        if provider == "openai"
                        else {"content": [block]}
                    )
                    return io.BytesIO(json.dumps(body).encode())

                model = review.providers()[provider]["model"]
                self.assertTrue(review.probe({"provider": provider, "confirm": model}, response)["verified"])

    def test_numeric_channels(self):
        import numpy as np

        np.savez_compressed(
            self.path / "results.npz", log__time_s=[0.0, 2.0, 4.0], log__r_BN_N=[[1, 2, 3], [4, 5, 6], [7, 8, 9]]
        )
        self.assertEqual(self.data.sample(self.runid, 2.5)["nearest_per_recorder"]["log"]["r_BN_N"], [4, 5, 6])

    def test_stdio(self):
        cmd = [sys.executable, "-B", "-X", "utf8", str(ROOT / "review.py"), "--mcp", "--data-dir", str(self.root)]
        with subprocess.Popen(
            cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, encoding="utf8"
        ) as p:
            try:

                def rpc(method, params, i):
                    d = {"jsonrpc": "2.0", "method": method, "params": params}
                    if i:
                        d.update(id=i)
                    p.stdin.write(json.dumps(d) + "\n")
                    p.stdin.flush()
                    if i:
                        return json.loads(p.stdout.readline())["result"]

                init = rpc(
                    "initialize",
                    {
                        "protocolVersion": "2025-11-25",
                        "capabilities": {},
                        "clientInfo": {"name": "orbit-test", "version": "1.0"},
                    },
                    1,
                )
                self.assertEqual(init["serverInfo"]["name"], "orbit-review")
                rpc("notifications/initialized", {}, None)
                names = {item["name"] for item in rpc("tools/list", {}, 2)["tools"]}
                self.assertEqual(
                    names,
                    {
                        "open_orbit_review",
                        "verify_orbit_connection",
                        "open_fleet_studio",
                        "get_review_snapshot",
                        "list_orbit_runs",
                        "get_orbit_parameters",
                        "get_orbit_sample",
                    },
                )
                r = rpc("tools/call", {"name": "list_orbit_runs", "arguments": {}}, 3)
                self.assertIn(self.runid, str(r))
                r = rpc("tools/call", {"name": "get_orbit_parameters", "arguments": {"run_id": self.runid}}, 4)
                self.assertIn("duration_s", str(r))
                r = rpc("tools/call", {"name": "verify_orbit_connection", "arguments": {}}, 5)
                self.assertIn("OR-", str(r))
                r = rpc("tools/call", {"name": "get_review_snapshot", "arguments": {}}, 6)
                self.assertIn("shared", str(r))
                p.stdin.close()
                p.wait(timeout=10)
            finally:
                if p.poll() is None:
                    p.terminate()


if __name__ == "__main__":
    unittest.main(verbosity=2)
