"""Offline recovery tests using a disposable loopback server and a 4 x 4 synthetic JPEG."""
from contextlib import closing, redirect_stderr, redirect_stdout
import hashlib
from http.client import HTTPConnection
import io
import json
from pathlib import Path
import secrets
import shutil
import sqlite3
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import recovery
import server
from test_server import PHOTO, sample


def checksum(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def send(port, op, value, cookie=""):
    host = "127.0.0.1:" + str(port)
    with closing(HTTPConnection("127.0.0.1", port, timeout=15)) as connection:
        connection.request("POST", "/api/" + op, json.dumps(value).encode(), {
            "Origin": "http://" + host, "Content-Type": "application/json", "X-JA": "1", "Cookie": cookie,
        })
        response = connection.getresponse()
        if response.status != 200:
            raise AssertionError(f"{op} failed ({response.status})")
        return json.loads(response.read().decode()), response.getheader("Set-Cookie", "").split(";")[0]


class RecoveryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        folder = tempfile.TemporaryDirectory(prefix="res34-")
        cls.addClassCleanup(folder.cleanup)
        cls.root = Path(folder.name)
        store = server.Store(cls.root / "临时值班")
        cls.key = secrets.token_urlsafe(18)
        cls.name = "测试甲"
        token = store.call("setup", dict(name=cls.name, password=cls.key, code=store.setup_code), "")["_cookie"]
        review_password = secrets.token_urlsafe(18)
        store.call("createUser", dict(name="测试乙", role="reviewer", password=review_password), token)
        other = store.call("login", dict(name="测试乙", password=review_password), "")["_cookie"]
        store.call("reviewPolicy", dict(enabled=True, note="模拟交叉复核"), token)
        ctx = [dict(time=f"15:00:{i:02d}", image=PHOTO) for i in range(11)]
        obj = sample(project=4, context=ctx)
        record = store.call("submit", {"record": obj}, token)["record"]
        cls.rid = record["id"]
        store.call("evidence", dict(id=cls.rid), other)
        store.call("transition", dict(id=cls.rid, version=0, target="已确认", note="模拟复核"), other)
        cls.file = store.folder / "backups" / store.call("backup", {}, token)["file"]
        cls.sha = checksum(cls.file)

    def cli(self, *args, ok=False):
        captured = io.StringIO()
        with redirect_stderr(captured), redirect_stdout(captured):
            outcome = recovery.main(list(map(str, args)))
        output = captured.getvalue()
        self.assertEqual(outcome, 0 if ok else 2, output)
        for private in (str(self.root), self.file.name, self.key, self.name, self.rid, PHOTO, "Traceback"):
            self.assertNotIn(private, output)
        return output

    def test_verification_checks_expected_hash_readonly(self):
        before = {f.name: checksum(f) for f in self.file.parent.iterdir()}
        self.assertIn(self.sha, self.cli("verify", self.file, ok=True))
        self.assertIn("独立摘要一致", self.cli("verify", self.file, "--sha256", self.sha.upper(), ok=True))
        result = recovery.verify(self.file, self.sha)
        self.assertEqual((result.accounts, result.records, result.screenshots, result.separate_review), (2, 1, 12, True))
        self.assertEqual(before, {f.name: checksum(f) for f in self.file.parent.iterdir()})

    def test_old_format_check_then_upgrade_only_copy(self):
        # Recreate the 3.3 table layout with these disposable values, no 3.4 seal.
        old = self.root / "模拟旧库.sqlite3"
        with closing(sqlite3.connect(self.file.as_uri() + "?mode=ro&immutable=1", uri=True)) as source:
            with closing(sqlite3.connect(old)) as target, target:
                target.execute("CREATE TABLE accounts(name TEXT PRIMARY KEY,role TEXT NOT NULL,salt BLOB NOT NULL,pwh BLOB NOT NULL,enabled INTEGER NOT NULL)")
                target.execute("CREATE TABLE records(id TEXT PRIMARY KEY,dupe TEXT UNIQUE NOT NULL,day TEXT NOT NULL,body TEXT NOT NULL)")
                target.execute("CREATE TABLE audit(seq INTEGER PRIMARY KEY AUTOINCREMENT,at TEXT,actor TEXT,action TEXT,detail TEXT,obj TEXT,payload TEXT,prev TEXT,hash TEXT)")
                for table in ("accounts", "records", "audit"):
                    for row in source.execute("SELECT * FROM " + table):
                        marks = ",".join("?" * len(row))
                        target.execute(f"INSERT INTO {table} VALUES({marks})", row)
        before = checksum(old)
        self.assertIn("旧版备份", self.cli("verify", old, "--sha256", before, ok=True))
        destination = self.root / "旧库迁移"
        recovery.restore(old, destination, before)
        upgraded = server.Store(destination)
        with closing(upgraded.connect()) as conn:
            self.assertEqual(conn.execute("PRAGMA user_version").fetchone()[0], server.SCHEMA_VERSION)
            self.assertTrue(server.integrity(conn))
        self.assertEqual(before, checksum(old))
        self.assertEqual(recovery.verify(old).version, 0)

    def test_connections_do_not_touch_empty_wal_and_shm(self):
        source = self.root / "空日志.sqlite3"
        shutil.copyfile(self.file, source)
        wal = source.with_name(source.name + "-wal")
        shm = source.with_name(source.name + "-shm")
        wal.write_bytes(b"")
        shm.write_bytes(b"synthetic transient data")
        before = {f: (checksum(f), f.stat().st_mtime_ns) for f in (source, wal, shm)}
        self.assertEqual(recovery.verify(source).sha256, self.sha)
        self.assertEqual(before, {f: (checksum(f), f.stat().st_mtime_ns) for f in before})

    def test_restore_and_real_login_evidence(self):
        target = self.root / "验证 新库"
        self.cli("restore", self.file, "--sha256", self.sha, "--target", target, ok=True)
        restored = target / "duty.sqlite3"
        self.assertEqual(self.sha, checksum(restored))
        self.assertEqual([restored], list(target.iterdir()))
        with server.serve(target, 0) as httpd:
            thread = threading.Thread(target=httpd.serve_forever, args=(0.025,), daemon=True)
            thread.start()
            try:
                port = httpd.server_port
                info, _ = send(port, "session", {})
                self.assertIsNone(info["user"])
                self.assertFalse(info["setup"])
                _, cookie = send(port, "login", dict(name=self.name, password=self.key))
                self.assertTrue(cookie)
                content, _ = send(port, "list", {}, cookie)
                self.assertTrue(content["separate"])
                self.assertEqual(len(content["records"]), 1)
                self.assertEqual(content["records"][0]["status"], "已确认")
                data, _ = send(port, "evidence", dict(id=self.rid), cookie)
                self.assertEqual(data["evidence"]["image"], PHOTO)
                self.assertEqual([it["image"] for it in data["evidence"]["context"]], [PHOTO] * 11)
                self.assertTrue(send(port, "audit", {}, cookie)[0]["valid"])
            finally:
                httpd.shutdown()
                thread.join(5)
        self.assertEqual(self.sha, checksum(self.file))

    def test_no_overwrite_or_parent_creation(self):
        existing = self.root / "保留"
        existing.mkdir()
        marker = existing / "duty.sqlite3"
        marker.write_bytes(b"not data")
        missing = self.root / "不存在" / "子目录"
        for target in (existing, marker, self.file, missing):
            self.cli("restore", self.file, "--sha256", self.sha, "--target", target)
        self.assertEqual(marker.read_bytes(), b"not data")
        self.assertEqual(checksum(self.file), self.sha)
        self.assertFalse(missing.parent.exists())

    def test_reject_mismatch_missing_and_live(self):
        target = self.root / "无摘要"
        self.cli("restore", self.file, "--target", target)
        for expected in ("0" * 64, "A" * 63, "非摘要"):
            self.cli("restore", self.file, "--sha256", expected, "--target", target)
        self.cli("verify", self.file.parent.parent / "duty.sqlite3")
        self.cli("verify", self.root / "不存在.sqlite3")
        self.assertFalse(target.exists())

    def test_nonempty_wal_is_never_ignored(self):
        f = self.root / "未关闭.sqlite3"
        shutil.copyfile(self.file, f)
        wal = f.with_name(f.name + "-wal")
        wal.write_bytes(b"not checkpointed")
        target = self.root / "旁文件目录"
        self.cli("restore", f, "--target", target, "--sha256", self.sha)
        self.assertFalse(target.exists())
        self.assertEqual(wal.read_bytes(), b"not checkpointed")

    def test_damaged_data_and_unexpected_schema(self):
        target = self.root / "损坏"
        for n, statement in enumerate((
            "UPDATE audit SET actor='模拟错误' WHERE seq=1",
            "UPDATE accounts SET enabled=0 WHERE role='admin'",
            "UPDATE records SET body='{}'",
            "CREATE VIEW unwanted AS SELECT 0",
            "CREATE TRIGGER bad AFTER INSERT ON records BEGIN SELECT 1; END",
            "PRAGMA user_version=900",
            None,
        )):
            file = self.root / f"异常输入{n}.sqlite3"
            if statement:
                shutil.copyfile(self.file, file)
                with closing(sqlite3.connect(file)) as conn, conn:
                    conn.execute(statement)
            else:
                file.write_bytes(self.file.read_bytes()[:2048])
            self.cli("restore", file, "--sha256", checksum(file), "--target", target)
            self.assertFalse(target.exists())

    def test_partial_copy_and_postcopy_validation(self):
        for n, name in enumerate(("fsync", "readback")):
            target = self.root / f"临时副本{n}"
            if name == "fsync":
                failure = patch.object(recovery.os, "fsync", side_effect=OSError("simulated"))
            else:
                result = recovery.verify(self.file)
                failure = patch.object(recovery, "_verify", side_effect=[result, sqlite3.DatabaseError()])
            with failure:
                self.cli("restore", self.file, "--sha256", self.sha, "--target", target)
            self.assertFalse(target.exists())
        self.assertEqual(checksum(self.file), self.sha)


if __name__ == "__main__":
    unittest.main(verbosity=2)
