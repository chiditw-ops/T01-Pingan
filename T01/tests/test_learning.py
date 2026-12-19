"""Isolated feedback and review tests. No training data is read from disk."""
from contextlib import closing
from pathlib import Path
import secrets
import sys
import tempfile
import unittest

sys.dont_write_bytecode = True
sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parents[1])]
import learn_store as learning
import server
from test_server import sample


def photo(h, t=36000, cam="东门", alert=True, opt_in=True, project=1):
    result = dict(project=project, title="客流初筛", alert=alert, blocked=False)
    if opt_in:
        result["x"] = [float(alert), .1, .2, .3, .4, .5, .6, .7, .8, 1]
    return dict(hash=h*64, t=t, cam=cam, results=[result], name=h+".jpg")


def batch(*items, day="2025-05-05"):
    return dict(id=secrets.token_hex(16), name="白班", captured=day, projects=[1],
                items=list(items), elapsed=100, events=sum(item["results"][0]["alert"] for item in items))


class Learning(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory(prefix="test-learning-")
        self.addCleanup(directory.cleanup)
        self.store = server.Store(Path(directory.name) / "isolated")
        register = dict(name="管理员", password=secrets.token_hex(12), code=self.store.setup_code)
        self.token = self.store.call("setup", register, "")["_cookie"]

    def save(self, b, user="管理员"):
        # Seed an authenticated journal entry, with the same serialization
        # and seal as the patrol-history endpoint.
        with closing(self.store.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            server.audit(db, user, server.PATROL_SAVED, b["id"], payload=server.dump(b))

    def mark(self, b, h, label="correct", user="管理员", role="admin", **changes):
        args = dict(batch=b["id"], hash=h*64, project=1, label=label)
        with closing(self.store.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            return learning.feedback(db, user, role, dict(args, **changes), server.audit)

    def rows(self):
        with closing(self.store.connect()) as db, db:
            db.execute("BEGIN")
            self.assertTrue(server.integrity(db))
            return learning.snapshot(db)

    def submit(self, **changes):
        fields = dict(originHash="a"*64, title="客流初筛", date="2025-05-05",
                      time="10:00:00", batch="白班", source="本机自动识别")
        return self.store.call("submit", dict(record=sample(**dict(fields, **changes))), self.token)["record"]["id"]

    def test_bounds_and_types(self):
        self.assertEqual(learning.validate_x([0, 1]*5), [0., 1.]*5)
        for bad in [True, False, None, "1", float("inf"), float("nan"), -.01, 1.01, 10**500]:
            with self.assertRaises(ValueError):
                learning.validate_x([0]*9+[bad])
        for bad in [None, (0,)*10, [], [0]*9, [0]*11]:
            with self.assertRaises(ValueError):
                learning.validate_x(bad)

    def test_only_owned_consented_results_and_valid_labels(self):
        b = batch(photo("a"), photo("b", alert=False), photo("c", opt_in=False))
        self.save(b)
        for role in ("viewer", "operator"):
            with self.assertRaises(PermissionError):
                self.mark(b, "a", role=role)
        with self.assertRaises(PermissionError):
            self.mark(b, "a", user="另一人", role="reviewer")
        for args in [dict(h="c"), dict(h="d"), dict(h="a", project=2), dict(h="a", project=True),
                     dict(h="a", x=[0]*10), dict(h="a", raw=False), dict(h="a", label="miss"),
                     dict(h="b", label="false"), dict(h="a", label="other"), dict(h="a", label=[])]:
            with self.assertRaises(ValueError):
                self.mark(b, **args)
        self.assertEqual(self.rows(), [])
        with self.assertRaises(ValueError):
            self.mark(b, "a", image="original")
        self.mark(b, "a")
        self.mark(b, "b", "miss")
        rows = self.rows()
        self.assertEqual([v["y"] for v in rows], [1, 1])
        self.assertEqual([v["raw"] for v in rows], [True, False])
        self.assertEqual(rows[0]["group"], rows[1]["group"])
        self.assertEqual(set(rows[0]), {"at","source","label","group","raw","key","hash","project","batch","cam","x","y"})

    def test_retry_revision_skip_undo_and_deletion_after_reload(self):
        a = batch(photo("a"))
        b = batch(photo("a", t=37800))
        self.save(a)
        self.save(b)
        self.assertTrue(self.mark(a, "a")["changed"])
        self.assertFalse(self.mark(a, "a")["changed"])
        self.mark(b, "a", "false")
        rows = self.rows()
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["y"], 0)
        self.assertEqual(rows[0]["batch"], b["id"])
        self.mark(b, "a", "skip")
        self.assertIsNone(self.rows()[0]["y"])
        self.assertTrue(self.mark(b, "a", "undo")["changed"])
        self.assertFalse(self.mark(b, "a", "undo")["changed"])
        self.store = server.Store(self.store.folder)
        self.assertEqual(self.rows(), [])

    def test_transitive_grouping_reupload_and_midnight(self):
        sets = [batch(photo("a"), photo("b", t=15000, cam="北口")),
                batch(photo("b", t=5000), photo("c", t=86399)),
                batch(photo("d", t=150), day="2025-05-06"),
                batch(photo("e", t=410), day="2025-05-06"),
                batch(photo("f", t=900), day="2025-05-06"),
                batch(photo("0", t=410, cam="中庭"), day="2025-05-06")]
        for b in sets:
            self.save(b)
        for b, h in zip(sets, "acdef0"):
            self.mark(b, h)
        groups = {row["hash"][0]:row["group"] for row in self.rows()}
        self.assertEqual(len({groups[h] for h in "acde"}), 1)
        self.assertEqual(len(set(groups.values())), 3)

    def test_review_decisions_reopen_and_reimport(self):
        b = batch(photo("a"))
        self.save(b)
        self.mark(b, "a", "false")
        rid = self.submit()
        self.assertEqual(self.rows()[0]["label"], "pending")
        duplicate = batch(photo("a", t=200, cam="西巷"))
        self.save(duplicate)
        for target in (b, duplicate):
            with self.assertRaises(PermissionError):
                self.mark(target, "a")
        for version, (state, value, label) in enumerate([
            ("已确认", 1, "correct"), ("已处置", 1, "correct"),
            ("待复核", None, "pending"), ("误报", 0, "false"),
            ("待复核", None, "pending"),
        ]):
            args = dict(id=rid, version=version, target=state, note="已核验")
            self.store.call("transition", args, self.token)
            row, = self.rows()
            self.assertEqual((row["y"], row["label"], row["source"]), (value, label, "review"))
            self.assertEqual(row["batch"], b["id"])
        self.assertTrue(server.verify_file(self.store.folder / "backups" / self.store.backup()))

    def test_review_cannot_attach_by_hash_alone_or_opt_in_retroactively(self):
        self.save(batch(photo("a")))
        for kw in [dict(title="其他提示"), dict(time="10:00:11"), dict(cam="中庭"),
                   dict(date="2025-05-06"), dict(originHash="b"*64), dict(project=2)]:
            self.submit(**kw)
        self.save(batch(photo("b")))
        self.assertEqual(self.rows(), [])


if __name__ == "__main__":
    unittest.main(verbosity=2)
