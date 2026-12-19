"""Profile isolation, opt-in local discovery and backward compatibility."""
import base64
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import secrets
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import provider

CLOUD = "https://vision.example.test/v1/chat/completions"


class Endpoint(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        h = self.server
        h.calls.append((self.path, self.headers.get("Authorization")))
        if h.on_get:
            h.on_get()
        self.send_response(h.status)
        if h.status == 307:
            self.send_header("Location", "/alternate")
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(h.body)))
        self.end_headers()
        try:
            self.wfile.write(h.body)
        except OSError:
            pass


class LocalProfiles(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix="T01-local-profiles-")
        self.addCleanup(tmp.cleanup)
        self.p = provider.Provider(tmp.name)
        h = self.h = ThreadingHTTPServer(("127.0.0.1", 0), Endpoint)
        self.local = "http://127.0.0.1:" + str(h.server_port) + "/v1"
        h.calls, h.status, h.on_get = [], 200, None
        h.body = json.dumps({"data": [{"id": "vision:7b"}, {"id": "vision:7b"},
                                    {"id": "<invalid>"}, {"id": "vl-2"}]}).encode()
        self.addCleanup(h.server_close)
        self.addCleanup(h.shutdown)
        threading.Thread(target=h.serve_forever, args=(.02,), daemon=True).start()

    def test_switch_and_clear_never_falls_back(self):
        cloud = self.p.save(CLOUD, "cloud", "", "", scope="cloud")
        cfg = self.p.save(self.local, "local", "", cloud["revision"], scope="local")
        self.assertEqual(self.h.calls, [])
        again = provider.Provider(self.p.path.parent)
        self.assertEqual(again.get(), cfg)
        self.assertEqual(again.profiles()["active"], "local")
        self.assertNotIn("cloud", again.get())
        with self.assertRaises(ValueError):
            again.test(cloud["revision"])
        off = again.clear(cfg["revision"])
        self.assertFalse(off["configured"])
        self.assertNotIn(off["revision"], ("", cfg["revision"], cloud["revision"]))
        self.assertEqual(again.profiles()["active"], "")
        self.assertTrue(again.profiles()["cloud"]["configured"])
        self.assertFalse(again.profiles()["local"]["configured"])
        back = again.save(CLOUD, "cloud", None, off["revision"], scope="cloud")
        self.assertFalse(back["local"])
        self.assertEqual(self.h.calls, [])

    def test_scope_and_discovery_restrictions(self):
        for url, scope in ((CLOUD, "local"), (self.local, "cloud")):
            with self.assertRaises(ValueError):
                self.p.save(url, "vl", "", "", scope=scope)
        with patch("socket.getaddrinfo", side_effect=AssertionError("Unexpected lookup")):
            for url in (CLOUD, "http://192.168.0.7", "https://127.0.0.1@example.test"):
                with self.assertRaises(ValueError):
                    self.p.models(url, "")
        self.assertEqual(self.h.calls, [])
        result = self.p.models(self.local, "")
        self.assertCountEqual(result["models"], ["vision:7b", "vl-2"])
        self.assertEqual(self.h.calls, [("/v1/models", None)])
        self.assertFalse(self.p.get()["configured"])
        self.h.status = 307
        with self.assertRaises(ValueError):
            self.p.models(self.local, "")
        self.assertEqual(len(self.h.calls), 2)
        self.h.status = 200
        self.h.body += b" " * 1048576
        with self.assertRaises(ValueError):
            self.p.models(self.local, "")

    def test_inflight_discovery_rechecks_revision(self):
        saved = self.p.save(self.local, "vl", "", "")
        rev = saved["revision"]
        with self.assertRaises(ValueError):
            self.p.models(self.local, "")
        self.assertEqual(self.h.calls, [])
        self.h.on_get = lambda: self.p.clear(rev)
        with self.assertRaises(ValueError):
            self.p.models(self.local, rev)
        self.assertFalse(self.p.get()["configured"])
        self.assertEqual(len(self.h.calls), 1)

    @unittest.skipUnless(os.name == "nt", "DPAPI requires Windows")
    def test_legacy_keys_stay_with_their_destinations(self):
        cloud, local = secrets.token_hex(18), secrets.token_hex(18)
        legacy = dict(url=CLOUD, model="cloud", revision=secrets.token_hex(16))
        legacy["secret"] = base64.b64encode(provider._dpapi(
            cloud.encode(), provider._binding(legacy), True)).decode()
        self.p.path.write_text(json.dumps(legacy), encoding="utf8")
        rev = self.p.profiles()["revision"]
        self.assertEqual(self.p.get()["model"], "cloud")
        self.p.models(self.local, rev)
        self.assertIsNone(self.h.calls[-1][1])
        here = self.p.save(self.local, "vl", local, rev)
        there = self.p.save(CLOUD, "cloud", None, here["revision"], scope="cloud")
        p = provider.Provider(self.p.path.parent)
        self.assertTrue(p.profiles()["local"]["hasKey"])
        for secret in (local, cloud):
            self.assertNotIn(secret, str(p.profiles()) + p.path.read_text("utf8"))
        with patch.object(provider, "_request", return_value="OK") as request:
            p.test(there["revision"])
            self.assertTrue(request.call_args.args[2] == cloud)
            p.models(self.local, there["revision"])
            self.assertTrue(self.h.calls[-1][1] == "Bearer " + local)
            new = p.save(self.local, "vl", None, there["revision"], scope="local")
            active = p.clear(new["revision"], scope="cloud")
            self.assertTrue(active["local"])
            self.assertNotEqual(active["revision"], new["revision"])
            p.test(active["revision"])
            self.assertTrue(request.call_args.args[2] == local)

    def test_permissions_and_transaction_release(self):
        import server
        s = server.Store(self.p.path.parent / "integration")
        password = secrets.token_hex(18)
        admin = s.call("setup", dict(code=s.setup_code, name="admin", password=password), "")["_cookie"]

        def call(who, op, **args):
            return s.call("provider", dict(action=op, args=args), who)

        for role in ("reviewer", "operator", "viewer"):
            s.call("createUser", dict(name=role, role=role, password=password), admin)
            user = s.call("login", dict(name=role, password=password), "")["_cookie"]
            for action, args in (("profiles", {}), ("models", dict(url=self.local, revision=""))):
                with self.assertRaises(server.Reject) as denied:
                    call(user, action, **args)
                self.assertEqual(denied.exception.status, 403)
        self.assertEqual(self.h.calls, [])
        released = threading.Event()

        def probe():
            if s.lock.acquire(timeout=1):
                s.lock.release()
                released.set()
        self.h.on_get = probe
        rev = call(admin, "profiles")["revision"]
        call(admin, "models", url=self.local, revision=rev)
        self.assertTrue(released.is_set())
        cfg = call(admin, "save", scope="local", url=self.local, model="vl", key="", revision=rev)
        self.assertTrue(cfg["local"])
        call(admin, "clear", scope="local", revision=cfg["revision"])
        self.assertEqual(call(admin, "profiles")["active"], "")
        self.assertTrue(s.call("audit", {}, admin)["valid"])


if __name__ == "__main__":
    unittest.main()
