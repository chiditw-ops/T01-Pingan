"""Exercise patrol history over a private loopback port with a temporary SQLite file."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from http.client import HTTPConnection
import json
from pathlib import Path
import secrets
import sys
import unittest
from unittest.mock import patch

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server as app
import test_server as fixture


def batch(**changes):
    payload = dict(
        id=secrets.token_hex(16), name="巡查批次", captured="2021-08-03",
        projects=[1, 3], events=1, elapsed=745, items=[
            dict(name="东门_103000.jpg", hash="a" * 64, cam="东门", t=37800, results=[
                dict(project=1, title="客流密度", alert=True, blocked=False),
                dict(project=3, title="连续时间不足", alert=False, blocked=True),
            ]),
            dict(name="无时间信息.png", hash="b" * 64, cam="", t=None, results=[
                dict(project=1, title="分析失败", alert=False, blocked=True)
            ])
        ])
    payload.update(changes)
    return payload


class Patrol(unittest.TestCase):
    setUp = fixture.DutyServer.setUp
    stop = fixture.DutyServer.stop
    raw = fixture.DutyServer.raw
    post = fixture.DutyServer.post
    bootstrap = fixture.DutyServer.bootstrap
    create = fixture.DutyServer.create

    def get(self, cookie="", rid=None, status=200, **headers):
        with closing(HTTPConnection("127.0.0.1", self.port, timeout=12)) as conn:
            conn.request("GET", "/api/patrol" + ("/" + rid if rid else ""),
                         headers={"Cookie":cookie, **headers})
            response = conn.getresponse()
            result = json.loads(response.read())
            self.assertEqual(response.status, status, result.get("error"))
            self.assertEqual(response.getheader("Cache-Control"), "no-store")
            return result

    def test_private_history_and_backup(self):
        admin = self.bootstrap()
        op = self.create(admin, "operator")
        viewer = self.create(admin, "viewer")
        a = batch()
        self.get(status=401)
        self.post("patrol", a, "", 401)
        self.post("patrol", a, viewer, 403)
        self.get(op, status=403, Origin="http://localhost")
        self.get(op, status=403, **{"Sec-Fetch-Site":"cross-site"})
        self.assertEqual(self.raw("patrol", a, op, {"X-JA":"0"})[0], 403)
        with patch.object(app, "now", return_value="2026-01-09 16:50:07"):
            saved = self.post("patrol", a, op)
            self.assertEqual(saved["created"], app.now())
            self.assertEqual(self.get(op)["today"], dict(images=2, events=1, batches=1))
        for foreign in (admin, viewer):
            self.assertEqual(self.get(foreign)["batches"], [])
            self.get(foreign, a["id"], 404)
            self.post("patrolRead", {"id":a["id"]}, foreign, 404)
        expected = dict(a, ok=True, created=saved["created"])
        self.assertEqual(self.get(op, a["id"]), expected)
        self.assertEqual(self.post("patrolRead", {"id":a["id"]}, op), expected)
        self.assertEqual(self.post("patrolList", {}, op), self.get(op))
        self.assertEqual(self.post("list", {}, op)["records"], [])
        self.assertEqual(self.post("list", {"date":a["captured"]}, admin)["records"], [])
        log = self.post("audit", {}, admin)
        self.assertTrue(log["valid"])
        self.assertNotIn("东门_103000.jpg", str(log["rows"]))
        self.assertIn(app.PATROL_SAVED, [row["action"] for row in log["rows"]])
        path = self.store.folder / "backups" / self.post("backup", {}, admin)["file"]
        app.restore(path, self.folder / "copy")
        db = app.Store(self.folder / "copy")
        token = db.call("login", dict(name="operator", password=self.password), "")["_cookie"]
        result = db.call("patrolRead", dict(id=a["id"]), token)
        self.assertEqual(result, dict(a, created=saved["created"]))
        self.post("setEnabled", dict(name="operator", enabled=False), admin)
        self.get(op, a["id"], 401)

    def test_duplicate_requests_and_today_not_limited_to_latest(self):
        cookie = self.bootstrap()
        a = batch()
        with ThreadPoolExecutor(3) as pool:
            submitted = list(pool.map(lambda _: self.raw("patrol", a, cookie), range(3)))
        self.assertTrue(all(r == submitted[0] and r[0] == 200 for r in submitted))
        self.post("patrol", dict(a, elapsed=111), cookie, 409)
        self.assertEqual(self.get(cookie)["today"]["batches"], 1)
        for i in range(16):
            self.post("patrol", batch(name="第%d组" % i), cookie)
        overview = self.get(cookie)
        self.assertEqual(overview["today"], dict(images=34, events=17, batches=17))
        self.assertEqual(len(overview["batches"]), 15)
        self.assertEqual(overview["batches"][0]["name"], "第15组")
        self.assertEqual(overview["batches"][0]["total"], 2)
        self.assertNotIn("items", overview["batches"][0])
        self.assertEqual(self.get(cookie, a["id"])["items"], a["items"])
        with patch.object(app, "now", return_value="2040-01-01 00:00:01"):
            self.assertEqual(self.get(cookie)["today"], dict(images=0, events=0, batches=0))

    def test_reject_unexpected_payloads(self):
        admin = self.bootstrap()
        rows = batch()["items"]
        result = rows[0]["results"][0]
        invalid = [
            dict(name=""), dict(name="测"*49), dict(image="data:image/jpeg;base64,bad"),
            dict(captured="2098-10-01"), dict(captured="2025-02-29"), dict(projects=[1, 3, 8]),
            dict(projects=[True, 3]), dict(projects=[1, 1, 3]), dict(projects=[1]),
            dict(items=rows*31), dict(items=[]), dict(id="not-an-id"),
            dict(events=-1), dict(events=True), dict(events=2), dict(elapsed=1.4),
        ]
        for changes in (dict(boxes=[]), dict(image="x"), dict(name="../x.jpg"),
                        dict(name=r"C:\test.jpg"), dict(hash="q"*64),
                        dict(t=-1), dict(t=True), dict(t=86400), dict(results=[result]*2),
                        dict(results=[dict(result, boxes=[])]),
                        dict(results=[dict(result, title="data:image/png;base64,xx")]),
                        dict(results=[dict(result, blocked="true")])):
            invalid.append(dict(items=[dict(rows[0], **changes)]))
        for changes in invalid:
            with self.subTest(changes=str(changes)[:72]):
                self.post("patrol", batch(**changes), admin, 400)
        self.assertEqual(self.get(admin)["batches"], [])

    def test_history_tamper_blocks_reads(self):
        admin = self.bootstrap()
        entry = batch()
        self.post("patrol", entry, admin)
        with closing(self.store.connect()) as db, db:
            db.execute("UPDATE audit SET payload='{}' WHERE action=?", (app.PATROL_SAVED,))
        self.get(admin, entry["id"], 409)
        self.assertFalse(app.verify_file(self.store.dbfile))


if __name__ == "__main__":
    unittest.main(verbosity=2)
