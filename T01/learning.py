"""Versioned local review-priority classifier. No image bytes in learning data."""
import contextlib
import hashlib
import json
import re
import threading

import learn_fit
import learn_store

RUN = '训练场景模型'
ENABLE = '启用场景模型'
ROLL = '回退场景模型'
DISMISS = '放弃候选模型'
PLAN = '设置训练时间'
TICK = '定时训练检查'
LABEL = '巡查学习反馈'
SAVED = '保存巡查摘要'
TRAIN_ACTIONS = (RUN, ENABLE, ROLL, DISMISS, PLAN, TICK)
VOID = dict(state='idle', stage='', pct=0)


def encode(data):
    return json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False)


def revision(samples, keys):
    # New, unrelated feedback does not invalidate a pending version.
    data = sorted((s['key'], s['group'], s['x'], s['cam'], s['raw'], s['y'])
                  for s in samples if s['key'] in keys)
    return hashlib.sha256(encode(data).encode()).hexdigest()


def must(ok, why='请检查学习操作参数'):
    if not ok:
        raise ValueError(why)


def journal(db):
    versions = {}
    stack = ['V0']
    used = set()
    schedule = dict(enabled=False, hour=2)
    tick = ''
    for action, at, raw in db.execute(
            'SELECT action,at,payload FROM audit WHERE action IN (?,?,?,?,?,?) ORDER BY seq', TRAIN_ACTIONS):
        if action == TICK:
            tick = at[:10]
            continue
        data = json.loads(raw)
        if action == PLAN:
            schedule = data
            continue
        key = data['id']
        if action == RUN:
            if versions:
                older = versions[next(reversed(versions))]
                if older['status']=='candidate':
                    older['status']='stale'
            versions[key] = dict(data, at=at)
            used.update(data['used'])
        elif action == ENABLE:
            versions[key]['status'] = 'published'
            stack.append(key)
        elif action == DISMISS:
            versions[key]['status'] = 'dismissed'
        elif action == ROLL:
            stack.pop()
    return versions, stack, used, schedule, tick


def viable(versions, active, samples):
    for v in reversed(list(versions.values())):
        if v['status'] == 'candidate':
            if v['base'] == active and v['proof'] == revision(samples, set(v['used'])):
                return v
            v['status'] = 'stale'
    return None


def trained(versions, active):
    return versions.get(active, {}).get('models', {})


def short(v):
    return {k: v[k] for k in ('id', 'base', 'at', 'results', 'status')}


def valid_rows(rows):
    return [s for s in rows if s['y'] in (0, 1)]


class Cancelled(Exception):
    pass


class Learning:
    def __init__(self, store, audit, sealed, now):
        self.store, self.audit, self.sealed, self.now = store, audit, sealed, now
        self.job = VOID.copy()
        self.running = None
        self.signal = threading.Condition()
        self.stop = threading.Event()
        self.halt = False
        self.timer = None
        self.cache = None

    def start_scheduler(self):
        if not self.timer:
            self.timer = threading.Thread(target=self._scheduler, name='T01-night', daemon=True)
            self.timer.start()

    def close(self):
        self.stop.set()
        with self.signal:
            self.halt = True
            self.signal.notify_all()
        if self.timer:
            self.timer.join(timeout=2)
        if self.running:
            self.running.join(timeout=2)

    def snapshot(self, db):
        # Do not replay the audit journal for each progress poll. This cache is
        # invalidated by the sequence number of every relevant committed change.
        seq = db.execute("""SELECT coalesce(max(seq),0) FROM audit WHERE obj<>'' OR action IN (?,?,?)""",
                         (LABEL, SAVED, RUN)).fetchone()[0]
        if not self.cache or seq != self.cache[0]:
            self.cache = seq, learn_store.snapshot(db)
        return self.cache[1]

    def status(self, db, role):
        rows = self.snapshot(db)
        samples = valid_rows(rows)
        versions, stack, used, schedule, _ = journal(db)
        active = stack[-1]
        viable(versions, active, samples)
        counts = dict(total=len(samples), images=len({s['hash'] for s in samples}),
                      pending=sum(s['key'] not in used for s in samples),
                      skipped=sum(s['label'] == 'skip' for s in rows),
                      review=sum(s['source'] == 'review' for s in samples),
                      miss=sum(s['label'] == 'miss' for s in samples),
                      false=sum(s['label'] == 'false' for s in samples))
        current = [dict(project=p, version='V0', metrics=None) for p in range(1, 7)]
        for key in stack[1:]:
            for entry in versions[key]['results']:
                if entry['pass']:
                    current[entry['project']-1].update(version=key, metrics=entry['new'])
        with self.signal:
            job = self.job.copy()
        recent = [{k: s[k] for k in ('project', 'cam', 'at', 'label', 'source')}
                  for s in reversed(rows[-20:])] if role in ('admin', 'reviewer') else []
        return dict(active=active, previous=stack[-2] if len(stack)>1 else None, job=job,
                    counts=counts, schedule=schedule, current=current, samples=recent,
                    trainedAt=next((v['at'] for v in reversed(list(versions.values()))), None),
                    ready=learn_fit.readiness(samples, used),
                    history=[short(v) for v in reversed(list(versions.values())[-40:])])

    def batch(self, db, actor, role, data):
        must(role != 'viewer' and set(data)=={'batch'} and isinstance(data['batch'], str)
             and re.fullmatch('[0-9a-f]{32}', data['batch']))
        raw = db.execute('SELECT payload FROM audit WHERE actor=? AND action=? AND detail=?',
                         (actor, SAVED, data['batch'])).fetchone()
        must(raw, '找不到本人保存的巡查批次')
        versions, stack, *_ = journal(db)
        active = stack[-1]
        models = trained(versions, active)
        labels = {r['key']:r for r in self.snapshot(db)} if role in ('admin','reviewer') else {}
        markers = {}
        for key in stack[1:]:
            for entry in versions[key]['results']:
                if entry['pass']:
                    markers[entry['project']] = key
        items = []
        for photo in json.loads(raw[0])['items']:
            for r in photo['results']:
                if 'x' not in r:
                    continue
                p = r['project']
                key = photo['hash'] + ':' + str(p)
                model = models.get(str(p))
                score, flag = None, None
                if model is not None:
                    score, flag = learn_fit.predict(model, dict(project=p, cam=photo['cam'],
                                                    x=r['x'], raw=r['alert']))
                review = labels.get(key) or {}
                label = review.get('label')
                if review.get('y') in (0,1):
                    label = 'correct' if review['y']==r['alert'] else 'false' if r['alert'] else 'miss'
                items.append(dict(hash=photo['hash'], project=p, label=label, source=review.get('source'),
                                  score=score, flag=flag, version=markers.get(p, 'V0')))
        return dict(active=active, items=items)

    def dispatch(self, db, name, role, args):
        must(set(args)=={'action','args'} and type(args['args']) is dict and type(args['action']) is str)
        action, data = args['action'], args['args']
        if action=='feedback':
            result=learn_store.feedback(db, name, role, data, self.audit)
            self.cache=None
            return result
        if action=='batch':
            return self.batch(db, name, role, data)
        if action=='status':
            must(not data)
            return self.status(db, role)
        if role!='admin':
            raise PermissionError('仅管理员可管理训练、计划与版本')
        if action=='schedule':
            must(set(data)=={'enabled','hour'} and type(data['enabled']) is bool
                 and type(data['hour']) is int and 0<=data['hour']<=23)
            self.audit(db, name, PLAN, '每天 %02d 时'%data['hour'] if data['enabled'] else '关闭',
                       payload=encode(data))
        elif action in ('pause','resume','cancel'):
            must(not data)
            with self.signal:
                state = self.job['state']
                must(state in ('running','paused') and not self.halt, '没有可操作的任务，请刷新')
                if action=='cancel':
                    self.halt=True
                    self.job.update(state='running', stage='正在取消')
                else:
                    must(state==('running' if action=='pause' else 'paused'), '训练状态已改变')
                    self.job['state']='paused' if action=='pause' else 'running'
                self.signal.notify_all()
            self.audit(db, name, dict(pause='暂停训练', resume='继续训练', cancel='取消训练')[action])
        elif action in ('publish','rollback','dismiss','train'):
            must(not self.busy(), '已有训练任务正在进行')
            versions, stack, used, _, _ = journal(db)
            active = stack[-1]
            samples = valid_rows(self.snapshot(db))
            candidate = viable(versions, active, samples)
            if action in ('publish','dismiss'):
                must(set(data)=={'id'} and candidate and data['id']==candidate['id'],
                     '候选版本已变化或验证样本已修订，请刷新并重新核对')
                self.audit(db, name, ENABLE if action=='publish' else DISMISS,
                           candidate['id'], payload=encode(data))
            else:
                must(not candidate, '请先决定是否启用待审核的候选版本')
                if action=='rollback':
                    must(set(data)=={'id'} and len(stack)>1 and data['id']==active, '没有可回退的对应版本')
                    self.audit(db, name, ROLL, active+' → '+stack[-2], payload=encode(data))
                else:
                    must(not data)
                    self.launch(db, name, versions, active, samples, used)
        else:
            raise ValueError('学习操作不存在')
        return self.status(db, role)

    def busy(self):
        return self.job['state'] in ('running','paused')

    def launch(self, db, name, versions, active, samples, used):
        ready=learn_fit.readiness(samples, used)
        must(any(row['ready'] for row in ready), '独立样本不足，请继续核对提示和未提示的图片')
        tag='V'+str(len(versions)+1)
        self.audit(db, name, '启动场景训练', tag+' · '+str(len(samples))+' 条反馈')
        db.commit()
        with self.signal:
            self.halt=False
            self.job=dict(state='running', stage='正在按来源分组', pct=0)
        self.running=threading.Thread(target=self.worker,
            args=(name, active, tag, samples, trained(versions, active), used),
            name='T01-fit', daemon=True)
        self.running.start()

    def progress(self, stage, pct):
        with self.signal:
            while self.job['state']=='paused' and not self.halt:
                self.signal.wait(1)
            if self.halt or self.stop.is_set():
                raise Cancelled
            self.job.update(stage=stage, pct=min(99, int(pct)))

    def worker(self, name, base, tag, samples, models, used):
        result=VOID.copy()
        try:
            out=learn_fit.train(samples, models, used, self.progress)
            keys=sorted(set(out['used']))
            must(keys)
            proof=revision(samples, set(keys))
            passed=any(r['pass'] for r in out['results'])
            while True:
                self.progress('核对新旧版本', 99)
                with self.store.lock:
                    if self.halt:
                        raise Cancelled
                    if self.job['state']=='paused':
                        continue
                    with contextlib.closing(self.store.connect()) as db,db:
                        db.execute('BEGIN IMMEDIATE')
                        must(self.sealed(db))
                        versions, stack, *_=journal(db)
                        must(base==stack[-1] and tag not in versions)
                        status='candidate' if passed else 'failed'
                        if revision(valid_rows(self.snapshot(db)), set(keys))!=proof:
                            status='stale'
                        data=dict(id=tag, base=base, proof=proof, used=keys,
                                  models=out['models'] if status=='candidate' else {},
                                  status=status, results=out['results'])
                        self.audit(db, name, RUN, tag, payload=encode(data))
                    result.update(stage='本轮训练已结束', pct=100)
                    with self.signal:
                        self.job=result
                    return
        except Cancelled:
            result.update(stage='已取消，原版本保持不变')
        except Exception:
            result.update(state='error',stage='训练未完成，原版本保持不变。请检查本机存储及数据完整性后重试。')
        with self.signal:
            self.job=result

    def check_schedule(self):
        stamp=self.now()
        with self.store.lock,contextlib.closing(self.store.connect()) as db,db:
            if self.stop.is_set() or self.busy():
                return
            row=db.execute('SELECT payload FROM audit WHERE action=? ORDER BY seq DESC LIMIT 1',(PLAN,)).fetchone()
            if not row:
                return
            plan=json.loads(row[0])
            if not plan['enabled'] or int(stamp[11:13])!=plan['hour']:
                return
            db.execute('BEGIN IMMEDIATE')
            must(self.sealed(db))
            versions, stack, used, current, tick=journal(db)
            if tick==stamp[:10] or plan!=current:
                return
            active=stack[-1]
            samples=valid_rows(self.snapshot(db))
            ok=not viable(versions,active,samples) and any(x['ready'] for x in learn_fit.readiness(samples,used))
            self.audit(db,'定时服务',TICK,'启动训练' if ok else '样本不足或已有待审核版本')
            if ok:
                self.launch(db,'定时服务',versions,active,samples,used)

    def _scheduler(self):
        while not self.stop.is_set():
            try:
                self.check_schedule()
            except Exception:
                with self.signal:
                    if not self.busy():
                        self.job=dict(state='error',stage='自动训练检查未完成，请核对数据及备份',pct=0)
            self.stop.wait(45)

