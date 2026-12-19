"""Local transport and provider contract tests. No external requests or real credentials."""
import base64
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import secrets
import socket
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import provider
# Test fixture from tests/test_server.py, a solid four-pixel-wide JPEG.
PHOTO = 'data:image/jpeg;base64,'+(
    '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/'
    '2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAEAAQDASIAAhEBAxEB/'
    '8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAABf/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AI8AqLf/2Q==')


class Endpoint(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        data = self.rfile.read(int(self.headers["Content-Length"]))
        self.server.calls.append((self.path, self.headers.get("Authorization"), json.loads(data)))
        self.send_response(self.server.code)
        if self.server.code == 307:
            self.send_header("Location", self.server.root + "/alternate")
        b = json.dumps({"choices": [{"message": {"content": self.server.answer}}]}).encode()
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)


class Tests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory(prefix="T01-api-")
        self.addCleanup(directory.cleanup)
        self.p = provider.Provider(directory.name)
        h = self.endpoint = ThreadingHTTPServer(("127.0.0.1", 0), Endpoint)
        self.root = h.root = "http://127.0.0.1:" + str(h.server_port)
        h.calls, h.code, h.answer = [], 200, "测试"
        self.addCleanup(h.server_close)
        self.thread = threading.Thread(target=h.serve_forever, args=(.02,), daemon=True)
        self.thread.start()
        self.addCleanup(h.shutdown)
        self.config = self.p.save(self.root, "mock-vl:7b", "", "")
        self.rev = self.config["revision"]

    @unittest.skipUnless(os.name == "nt", "DPAPI is Windows-specific")
    def test_per_user_credential_and_migration(self):
        token = secrets.token_hex(24)
        updated = self.p.save(self.root + "/v1", "mock", token, self.rev)
        rev = updated["revision"]
        again = provider.Provider(self.p.path.parent)
        self.assertEqual(again.get(), updated)
        self.assertTrue(updated["hasKey"])
        self.assertNotIn(token, str(updated))
        self.assertNotIn(token, self.p.path.read_text("utf8"))
        with self.assertRaises(ValueError):
            again.save(self.root + "/other", "mock", None, rev)
        with self.assertRaises(ValueError):
            again.test(self.rev)
        with self.assertRaises(ValueError):
            again.clear(self.rev)
        self.assertEqual(len(self.endpoint.calls), 0)
        rev = again.save(self.root + "/v1/chat/completions", "new", None, rev)["revision"]
        self.assertIn("ms", again.test(rev))
        self.assertTrue(self.endpoint.calls[-1][1] == "Bearer " + token)
        self.endpoint.answer = json.dumps({"items": [dict(project=6, verdict="clear", reason=token)]})
        with self.assertRaises(ValueError) as raised:
            self.p.review(rev, PHOTO, [6])
        self.assertNotIn(token, str(raised.exception))
        data = json.loads(self.p.path.read_text("utf8"))
        data["url"] = self.root + "/else/chat/completions"
        self.p.path.write_text(json.dumps(data), encoding="utf8")
        with self.assertRaises(ValueError):
            self.p.test(rev)
        self.assertEqual(len(self.endpoint.calls), 2)
        self.assertFalse(self.p.clear(rev)["configured"])
        self.assertFalse(self.p.path.exists())

    def test_probe_and_thumbnail(self):
        self.assertEqual(self.config["url"], self.root + "/v1/chat/completions")
        self.assertTrue(self.config["local"])
        self.assertFalse(self.config["hasKey"])
        self.assertIn("message", self.p.test(self.rev))
        path, header, body = self.endpoint.calls[0]
        self.assertEqual(path, "/v1/chat/completions")
        self.assertIsNone(header)
        self.assertEqual(body["model"], "mock-vl:7b")
        self.assertIn("data:image/png;base64,", body["messages"][0]["content"][1]["image_url"]["url"])
        box = [.5, .5, .1, .4]
        rows = [dict(project=6, verdict="possible", reason="物体呈细长状", box=box),
                dict(project=4, verdict="uncertain", reason="需要另一个角度")]
        self.endpoint.answer = chr(96)*3 + "json\n" + json.dumps(dict(items=rows)) + "\n" + chr(96)*3
        decoded = base64.b64decode(PHOTO.split(",")[1])
        metadata = b"private-camera-metadata"
        modified = decoded[:2] + b"\xff\xe1" + (len(metadata)+2).to_bytes(2, "big") + metadata + decoded[2:]
        image = "data:image/jpeg;base64," + base64.b64encode(modified).decode()
        response = self.p.review(self.rev, image, [4, 6])
        self.assertEqual(response["items"], [dict(rows[1], box=None), rows[0]])
        forwarded = self.endpoint.calls[-1][2]["messages"][0]["content"][1]["image_url"]["url"]
        self.assertNotIn(metadata, base64.b64decode(forwarded.split(",")[1]))
        self.assertNotIn("image", response)

    def test_rejected_inputs_do_not_send(self):
        for url in ("http://public.example/v1", "https://169.254.169.254/internal",
                    "https://192.168.5.2/v1", "https://[::ffff:127.0.0.1]/v1",
                    "https://[fc00::1]/", "https://0x7f000001", "https://localhost.admin@evil.test",
                    "https://example.net?key=abc", "https://example.net/../admin",
                    "https://example.net#auth", "https://example.net:93233/",
                    "file:///private", "https://a.test/c%0D", "https://name.internal"):
            with self.assertRaises(ValueError):
                self.p.save(url, "mock", "", self.rev)
        for image in ("https://images.test/a.jpg", PHOTO + "a", PHOTO[:90], "a" * 550001):
            with self.assertRaises(ValueError):
                self.p.review(self.rev, image, [1])
        for projects in ([], [2, 3, 8], [True], [1, 1], [6, 7], ["1"]):
            with self.assertRaises(ValueError):
                self.p.review(self.rev, PHOTO, projects)
        self.assertEqual(self.endpoint.calls, [])

    def test_dns_rejects_mixed_answers(self):
        cfg = self.p.save("https://vision.example.test/v1", "model", "", self.rev)
        self.assertFalse(cfg["local"])
        records = [(socket.AF_INET, socket.SOCK_STREAM, 6, "", (ip, 443))
                   for ip in ("8.8.8.8", "127.0.0.1")]
        with patch.object(socket, "getaddrinfo", return_value=records), patch.object(
                provider.http.client, "HTTPSConnection") as conn:
            with self.assertRaises(ValueError):
                self.p.test(cfg["revision"])
            conn.assert_not_called()
        self.assertEqual(self.endpoint.calls, [])

    def test_synthetic_gateway_route_is_limited_to_the_event_endpoint(self):
        host = "llm.markyin.com"
        record = (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("198.18.0.74", 443))
        with patch.object(socket, "getaddrinfo", return_value=[record]), patch.object(
                provider.http.client, "HTTPSConnection") as conn:
            self.assertEqual(["198.18.0.74"], list(map(str, provider._resolve(host, 443, False, event_route=True))))
            for url in ("https://example.test/v1", "https://llm.markyin.com:8443/v1",
                        "https://llm.markyin.com/other"):
                with self.assertRaises(ValueError):
                    provider._request(provider._endpoint(url)[0], False, "", {})
            conn.assert_not_called()
        private = (socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", 443))
        with patch.object(socket, "getaddrinfo", return_value=[record,private]):
            with self.assertRaises(ValueError):
                provider._resolve(host, 443, False, event_route=True)

    def test_probe_does_not_claim_vision_for_just_any_text(self):
        self.endpoint.answer = "A text response"
        self.assertIn("未核实", self.p.test(self.rev)["message"])
        self.endpoint.answer = "Left red, right blue"
        self.assertIn("顺序正确", self.p.test(self.rev)["message"])

    def test_https_no_key_is_supported_without_transmitting_anything(self):
        import ssl
        cfg = self.p.save("https://vision.example.test/api/v1", "model", "", self.rev)
        records = [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("8.8.8.8", 443))]
        with patch.object(socket, "getaddrinfo", return_value=records) as dns, patch.object(
                provider.http.client, "HTTPSConnection") as construct, patch.object(
                socket, "socket") as sock:
            client = construct.return_value
            client.connect.side_effect = lambda: client._create_connection(("unused.test", 443))
            reply = client.getresponse.return_value.__enter__.return_value
            reply.status = 200
            reply.read.return_value = b'{"choices":[{"message":{"content":"text"}}]}'
            self.assertIn("message", self.p.test(cfg["revision"]))
            self.assertEqual(construct.call_args.args, ("vision.example.test", 443))
            context = construct.call_args.kwargs["context"]
            self.assertTrue(context.check_hostname)
            self.assertEqual(context.verify_mode, ssl.CERT_REQUIRED)
            dns.assert_called_once()
            sock.return_value.connect.assert_called_once_with(("8.8.8.8", 443))
            self.assertNotIn("Authorization", client.request.call_args.args[3])
            self.assertEqual(client.request.call_args.args[1], "/api/v1/chat/completions")

    def test_network_errors_and_response_contract(self):
        for status in (401, 403, 429, 500, 307):
            self.endpoint.code = status
            self.endpoint.answer = "private-upstream-detail"
            with self.assertRaises(ValueError) as raised:
                self.p.test(self.rev)
            self.assertNotIn(self.endpoint.answer, str(raised.exception))
        self.assertEqual(len(self.endpoint.calls), 5)
        self.endpoint.code = 200
        one = dict(project=2, verdict="clear", reason="未见明显迹象")
        for output in ("x" * 140000, "", "plain text", json.dumps({"items": [one]}),
                       json.dumps({"items": [one, one]}),
                       json.dumps({"items": [one, dict(one, project=9)]})):
            self.endpoint.answer = output
            with self.assertRaises(ValueError):
                self.p.review(self.rev, PHOTO, [2, 3])
        one["box"] = [0, 0, .45, .1]
        one["verdict"] = "possible"
        self.endpoint.answer = json.dumps([one])
        self.assertIsNone(self.p.review(self.rev, PHOTO, [2])["items"][0]["box"])

    def test_endpoint_changed_while_busy(self):
        def modify(*_):
            self.p.clear(self.rev)
            return "文字响应"
        with patch.object(provider, "_request", side_effect=modify):
            with self.assertRaises(ValueError):
                self.p.test(self.rev)
        self.assertFalse(self.p.get()["configured"])

    def test_duty_permissions_and_isolation(self):
        import server
        store = server.Store(self.p.path.parent / "integration")
        pwd = secrets.token_hex(16)
        admin = store.call("setup", dict(code=store.setup_code, name="admin", password=pwd), "")["_cookie"]
        def call(who, action, **args):
            return store.call("provider", dict(action=action, args=args), who)
        def login(role):
            store.call("createUser", dict(name=role, role=role, password=pwd), admin)
            return store.call("login", dict(name=role, password=pwd), "")["_cookie"]
        operator, viewer = login("operator"), login("viewer")
        for who in ("", viewer):
            with self.assertRaises(server.Reject):
                call(who, "get")
        for action in ("save", "test", "clear"):
            with self.assertRaises(server.Reject) as denied:
                call(operator, action, revision="")
            self.assertEqual(denied.exception.status, 403)
        key = secrets.token_hex(23) if os.name == "nt" else ""
        saved = call(admin, "save", url=self.root, model="mock-vl:7b", key=key, revision="")
        self.assertEqual(self.endpoint.calls, [])
        rev = saved["revision"]
        self.assertNotIn("key", call(operator, "get"))
        with self.assertRaises(server.Reject):
            call(operator, "review", revision="", projects=[6], image=PHOTO)
        with self.assertRaises(server.Reject):
            call(operator, "review", revision=rev, projects=[8], image=PHOTO)
        self.assertEqual(self.endpoint.calls, [])
        self.endpoint.answer = json.dumps({"items": [dict(project=6, verdict="uncertain", reason="无法判断")]})
        raw = provider._request
        def checked(*args):
            released = threading.Event()
            def probe():
                if store.lock.acquire(timeout=.6):
                    store.lock.release()
                    released.set()
            worker = threading.Thread(target=probe)
            worker.start()
            worker.join(timeout=1)
            self.assertTrue(released.is_set(), "Do not hold the transaction lock during inference")
            return raw(*args)
        with patch.object(provider, "_request", side_effect=checked):
            answer = call(operator, "review", revision=rev, projects=[6], image=PHOTO)
        self.assertEqual(answer["items"][0]["verdict"], "uncertain")
        self.assertEqual(len(self.endpoint.calls), 1)
        self.assertFalse(call(admin, "clear", revision=rev)["configured"])
        self.assertTrue(store.call("audit", {}, admin)["valid"])
        data = store.dbfile.read_bytes()
        if key:
            self.assertFalse(key.encode() in data)
        self.assertNotIn(PHOTO.encode(), data)
        self.assertNotIn(self.root.encode(), data)
        self.assertEqual(store.call("list", {}, operator)["records"], [])


if __name__ == "__main__":
    unittest.main()

