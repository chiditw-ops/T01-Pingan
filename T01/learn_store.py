"""Learning feedback on the duty journal, without a second image or event store.

The caller owns the authenticated transaction and has checked the journal seal.
Only patrol outcomes that opted in at analysis time carry a feature vector.
"""
import datetime as dt
import hashlib
import json
import math
import re


_SAVED = "保存巡查摘要"
_FEEDBACK = "巡查学习反馈"
_LABELS = ("correct", "false", "miss", "skip", "undo")
_GAP = 300   # Join nearby photos of the same point across separate imports.


def validate_x(x):
    if (type(x) is not list or len(x) != 10 or
            any(type(v) not in (int, float) or not 0 <= v <= 1 or not math.isfinite(v) for v in x)):
        raise ValueError("学习特征须为 10 个介于 0 和 1 之间的有限数值")
    return [float(v) for v in x]


def _fields(args):
    if type(args) is not dict or set(args) != {"batch", "hash", "project", "label"}:
        raise ValueError("请仅提供巡查批次、图片摘要、项目及反馈结果")
    batch, h, n, label = (args[k] for k in ("batch", "hash", "project", "label"))
    if not (isinstance(batch, str) and re.fullmatch("[0-9a-f]{32}", batch) and
            isinstance(h, str) and re.fullmatch("[0-9a-f]{64}", h) and
            type(n) is int and 1 <= n <= 6 and label in _LABELS):
        raise ValueError("请核对反馈批次、图片摘要、项目和结果")
    return batch, f"{h}:{n}", label


def _observations(batch):
    """A repeated hash within a single batch makes its time/point ambiguous."""
    by_key = {}
    for photo in batch["items"]:
        for result in photo["results"]:
            n, h = result["project"], photo["hash"]
            key = f"{h}:{n}"
            if key in by_key or "x" not in result or n not in range(1, 7) or result["title"] == "分析失败":
                by_key[key] = None
                continue
            by_key[key] = dict(key=key, hash=h, project=n, raw=result["alert"], x=validate_x(result["x"]),
                               batch=batch["id"], cam=photo["cam"], t=photo["t"], day=batch["captured"],
                               title=result["title"])
    return {k: o for k, o in by_key.items() if o is not None}


def _target(raw, label):
    if label == "false" and not raw:
        raise ValueError("原图未提示，不能登记为误报")
    if label == "miss" and raw:
        raise ValueError("原图已有提示，不能登记为漏检")
    return {"correct": int(raw), "false": 0, "miss": 1, "skip": None, "undo": None}[label]


def feedback(db, name, role, args, audit):
    """Append a revision. The server serializes writes with BEGIN IMMEDIATE."""
    if role not in ("admin", "reviewer"):
        raise PermissionError("仅管理员或复核员可登记学习反馈")
    batch, key, label = _fields(args)
    row = db.execute("SELECT payload FROM audit WHERE actor=? AND action=? AND detail=?",
                     (name, _SAVED, batch)).fetchone()
    if not row:
        raise PermissionError("找不到本人保存的巡查批次")
    obs = _observations(json.loads(row[0])).get(key)
    if not obs or obs["batch"] != batch:
        raise ValueError("未找到已授权且匹配的图片分析结果，请核对批次")
    # A second upload, renamed batch or changed point must not bypass a
    # formal review or a two-person review policy. Only #10 may label it.
    if db.execute("""SELECT 1 FROM records WHERE json_extract(body,'$.originHash')=?
                     AND json_extract(body,'$.project')=? LIMIT 1""",
                  (obs["hash"], obs["project"])).fetchone():
        raise PermissionError("该图此项目已送审，请通过复核看板处理")
    _target(obs["raw"], label)
    prior = db.execute("""SELECT payload FROM audit WHERE actor=? AND action=? AND detail=?
                          ORDER BY seq DESC LIMIT 1""", (name, _FEEDBACK, key)).fetchone()
    previous = json.loads(prior[0]) if prior else None
    changed = (previous is not None and previous["label"] != "undo") if label == "undo" else previous != args
    if changed:
        encoded = json.dumps(args, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
        audit(db, name, _FEEDBACK, key, payload=encoded)
    return dict(key=key, label=label, changed=changed)


class _Sources:
    """Compute transitive components before filtering or deduplicating labels."""
    def __init__(self):
        self.parent = {}
        self.timeline = {}

    def group(self, h):
        root = h
        while self.parent[root] != root:
            root = self.parent[root]
        while self.parent[h] != root:
            prev = self.parent[h]
            self.parent[h] = root
            h = prev
        return root

    def link(self, a, b):
        x, y = self.group(a), self.group(b)
        self.parent[max(x, y)] = min(x, y)

    def add_batch(self, observations):
        # All projects for a photo share one source. Include even an
        # unlabelled authorized bridge photo linking two labelled groups.
        photos = {v["hash"]: v for v in observations.values()}
        if not photos:
            return
        first = next(iter(photos))
        for h, photo in photos.items():
            self.parent.setdefault(h, h)
            self.link(first, h)
            if photo["cam"] and photo["t"] is not None:
                stamp = dt.date.fromisoformat(photo["day"]).toordinal() * 86400 + photo["t"]
                self.timeline.setdefault(photo["cam"], []).append((stamp, h))

    def finish(self):
        for rows in self.timeline.values():
            rows.sort()
            for (a, h), (b, k) in zip(rows, rows[1:]):
                if b - a <= _GAP:
                    self.link(h, k)


def _reviews(db):
    # Project only non-image scalars in SQLite. Never materialize screenshots,
    # evidence clips or review notes as training data.
    return db.execute("""
        SELECT json_extract(r.body,'$.submittedBy','$.batch','$.originHash','$.project',
                   '$.date','$.cam','$.time','$.title','$.status','$.demo'),
               first.seq, last.seq, last.at
        FROM records r
        JOIN audit first ON first.seq=(SELECT min(seq) FROM audit WHERE obj=r.id)
        JOIN audit last ON last.seq=(SELECT max(seq) FROM audit WHERE obj=r.id)
        ORDER BY last.seq
    """)


def snapshot(db):
    """Return current decisions from the same read transaction, oldest first."""
    sources = _Sources()
    batches, evidence, manual = {}, {}, {}
    journal = db.execute("""SELECT seq,at,actor,action,detail,payload FROM audit
                            WHERE action IN (?,?) ORDER BY seq""", (_SAVED, _FEEDBACK))
    for seq, at, actor, action, detail, payload in journal:
        if action == _SAVED:
            batch = json.loads(payload)
            obs = _observations(batch)
            if not obs or batch["id"] != detail:
                continue
            batches[actor, detail] = obs
            sources.add_batch(obs)
            for key, o in obs.items():
                match = (actor, batch["name"], key, o["day"], o["cam"], o["t"], o["title"])
                evidence.setdefault(match, (seq, o))
        else:
            batch, key, label = _fields(json.loads(payload))
            obs = batches.get((actor, batch), {}).get(key)
            if not obs or key != detail:
                continue
            if label == "undo":
                manual.pop((actor, key), None)
            else:
                manual[actor, key] = (seq, obs, _target(obs["raw"], label), label, "manual", at)
    if not batches:
        return []
    sources.finish()
    # Preserve past source membership even when every previously labelled photo
    # in a batch is withdrawn. A new label from this batch is training-only.
    past = set()
    for row in db.execute("SELECT payload FROM audit WHERE action='训练场景模型'"):
        for key in json.loads(row[0])['used']:
            h = key.partition(':')[0]
            if h in sources.parent:
                past.add(sources.group(h))
    current = {}
    for row in manual.values():
        key = row[1]["key"]
        if key not in current or row[0] > current[key][0]:
            current[key] = row

    # A formal case supersedes any earlier personal label for that image
    # and project. Require an exact, pre-existing patrol outcome to use it.
    # Reopened, unresolved or conflicting cases remain excluded from training.
    formal = {}
    for data, created_seq, seq, at in _reviews(db):
        actor, batch, h, project, day, cam, time, title, status, demo = json.loads(data)
        key = f"{h}:{project}"
        current.pop(key, None)
        if demo is not False:
            continue
        t = sum(int(v)*k for v, k in zip(time.split(":"), (3600, 60, 1)))
        saved = evidence.get((actor, batch, key, day, cam, t, title))
        if not saved or saved[0] >= created_seq:
            continue
        obs = saved[1]
        y = {"已确认": 1, "已处置": 1, "误报": 0}.get(status)
        if key in formal and formal[key][2] != y:
            y = None
        label = "pending" if y is None else "correct" if y == obs["raw"] else "miss" if y else "false"
        formal[key] = (seq, obs, y, label, "review", at)
    current.update(formal)
    rows = []
    for _, obs, y, label, source, at in sorted(current.values(), key=lambda r: r[0]):
        rec = {k: obs[k] for k in ("key", "hash", "project", "raw", "x", "batch", "cam")}
        group = hashlib.sha256(sources.group(obs["hash"]).encode("ascii")).hexdigest()
        if sources.group(obs["hash"]) in past:
            rec["past_source"] = True
        rows.append(dict(rec, group=group, y=y, label=label, source=source, at=at))
    return rows
