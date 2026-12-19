"""Offline binary review-priority learning. No photos, external services or package dependencies."""
from collections import defaultdict
import hashlib
import math

POINTS = ('东门', '中庭', '西巷', '北口')
MIN_TRAIN, MIN_TEST = 8, 4


def _vector(row):
    x = row['x']
    if (len(x) != 10 or any(type(v) not in (float, int) or not 0 <= v <= 1 for v in x)
            or x[0] != int(row['raw'])):
        raise ValueError('学习特征无效')
    return tuple(x) + tuple(float(row['cam'] == point) for point in POINTS)


def _score(weights, x):
    z = weights[-1] + sum(w * a for w, a in zip(weights, x))
    return 1 / (1 + math.exp(-max(-45, min(45, z))))


def predict(model, sample):
    if model['project'] != sample['project']:
        raise ValueError('场景模型与项目不匹配')
    score = _score(model['weights'], _vector(sample))
    return score, score >= model['threshold']


def _sets(samples, used):
    # The storage layer resolves transitive components across batches. Also
    # union hash collisions here so a repeated file can never straddle a split.
    rows = [s for s in samples if s.get('y') in (0, 1) and s['project'] in range(1, 7)]
    parent = {}

    def find(k):
        parent.setdefault(k, k)
        while k != parent[k]:
            parent[k] = parent[parent[k]]
            k = parent[k]
        return k

    for s in rows:
        a, b = find(s['group']), find(s['hash'])
        parent[max(a, b)] = min(a, b)
    used_hashes = {k.split(':', 1)[0] for k in used if ':' in k}
    old = {find(s['group']) for s in rows if s.get('past_source') or s['key'] in used or s['hash'] in used_hashes}
    projects = {p: defaultdict(list) for p in range(1, 7)}
    seen = set()
    for s in sorted(rows, key=lambda r: r['key']):
        v = (s['hash'], s['project'])
        if v not in seen:
            seen.add(v)
            projects[s['project']][find(s['group'])].append(s)
    return projects, old


def _select(groups, fresh, pos, neg):
    # Deterministic group stratification uses class counts alone. Features,
    # model outputs and prior scores are never used to pick the holdout.
    order = sorted(fresh, key=lambda k: hashlib.sha256(k.encode('utf8')).digest())
    counts = {}
    for k in order:
        n = sum(r['y'] for r in groups[k])
        counts[k] = (n, len(groups[k])-n)
    limit = (pos-MIN_TRAIN, neg-MIN_TRAIN, len(groups)-2)
    # Pareto frontier per capped class/group count. Smaller actual counts
    # preserve more examples for fitting and dominate larger equivalent states.
    states = {(0, 0, 0): {(0, 0, 0): ()}}
    goal = (MIN_TEST, MIN_TEST, 2)
    for k in order:
        p, n = counts[k]
        last = [item for bucket in states.values() for item in bucket.items()]
        for (a, b, c), keys in last:
            v = (a+p, b+n, c+1)
            if any(x > y for x, y in zip(v, limit)):
                continue
            tag = tuple(min(x, y) for x, y in zip(v, goal))
            bucket = states.setdefault(tag, {})
            if any(all(x <= y for x, y in zip(u, v)) for u in bucket):
                continue
            for u in list(bucket):
                if all(x <= y for x, y in zip(v, u)):
                    del bucket[u]
            bucket[v] = keys+(k,)
        if goal in states:
            break
    if goal not in states:
        return set()
    (a, b, c), chosen = min(states[goal].items(), key=lambda t: (sum(t[0]), t[0]))
    kept = set(chosen)
    # Aim for one third of the new data, preserving the training minimums.
    target = sum(len(groups[k]) for k in order) / 3
    for k in order:
        if a+b >= target:
            break
        p, n = counts[k]
        if (k not in kept and a+p <= limit[0] and b+n <= limit[1] and len(kept) < limit[2]
                and abs(a+b+p+n-target) < target-a-b):
            kept.add(k)
            a, b = a+p, b+n
    return kept


def _plan(project, groups, old):
    fresh = set(groups) - old
    total = sum(map(len, groups.values()))
    pos = sum(r['y'] for g in groups.values() for r in g)
    neg = total-pos
    hold = set()
    if min(pos, neg) < MIN_TRAIN+MIN_TEST:
        reason = '正负样本各需至少 12 条'
    elif len(groups) < 4:
        reason = '至少需要 4 个独立来源组'
    elif len(fresh) < 2:
        reason = '盲测至少需要 2 个全新来源组'
    else:
        hold = _select(groups, fresh, pos, neg)
        reason = '' if hold else '请补充独立来源，训练正负各需 8 条，盲测正负各需 4 条'
    info = dict(project=project, total=total, positive=pos, negative=neg,
                groups=len(groups), fresh=sum(len(groups[k]) for k in fresh),
                ready=bool(hold), reason=reason)
    return info, hold


def readiness(samples, used):
    projects, old = _sets(samples, used)
    return [_plan(p, g, old)[0] for p, g in projects.items()]


def _fit(p, rows, update):
    data = [(_vector(s), s['y']) for s in rows]
    pos = sum(y for x, y in data)
    neg = len(data)-pos
    w = [0.0] * (len(data[0][0])+1)
    # Balanced cross entropy with L2 on features, unpenalized intercept.
    for epoch in range(100):
        if epoch % 5 == 0:
            update(epoch)
        grad = [.01*a for a in w]
        grad[-1] = 0.
        for x, y in data:
            err = (_score(w, x)-y) * .5 / (pos if y else neg)
            for j, a in enumerate(x):
                grad[j] += err * a
            grad[-1] += err
        w = [a-.8*b for a, b in zip(w, grad)]
    # Optimize the operating point exclusively on training predictions.
    ordered = sorted(((_score(w, x), y) for x, y in data), reverse=True)
    tp = 0
    best = (-1., -1., -1.)
    for n, (score, y) in enumerate(ordered, 1):
        tp += y
        if n < len(ordered) and ordered[n][0] == score:
            continue
        threshold = (score + (ordered[n][0] if n < len(ordered) else 0.)) / 2
        key = (2*tp/(n+pos), tp/pos, -abs(.5-threshold))
        if key > best:
            best, cut = key, threshold
    return dict(project=p, weights=w, threshold=cut)


def _metrics(model, test):
    flags = [(predict(model, s)[1] if model else bool(s['raw']), s['y']) for s in test]
    tp = sum(v and y == 1 for v, y in flags)
    fp = sum(v and y == 0 for v, y in flags)
    fn = sum(not v and y == 1 for v, y in flags)
    tn = len(flags)-tp-fp-fn
    # The holdout contains both classes. Precision is undefined without positive predictions.
    return dict(tp=tp, fp=fp, tn=tn, fn=fn, precision=tp/(tp+fp) if tp+fp else None,
                recall=tp/(tp+fn), accuracy=(tp+tn)/len(flags), f1=2*tp/(2*tp+fp+fn))


def train(samples, models, used, progress):
    progress('核对样本来源', 0)
    projects, old = _sets(samples, used)
    saved, consumed, results = dict(models), set(), []
    for p, groups in projects.items():
        start = 16*(p-1)+1
        progress(f'项目 {p:02} · 检查来源组', start)
        info, hold = _plan(p, groups, old)
        out = {'project': p, 'train': 0, 'test': 0, 'old': None, 'new': None,
               'pass': False, 'reason': info['reason']}
        results.append(out)
        if not hold:
            continue
        fit, test = [], []
        for k, g in groups.items():
            (test if k in hold else fit).extend(g)
        model = _fit(p, fit, lambda i: progress(f'项目 {p:02} · 校准复核建议', start+1+i*12//100))
        progress(f'项目 {p:02} · 独立盲测', start+14)
        a, b = _metrics(models.get(str(p)), test), _metrics(model, test)
        passed = (b['f1'] > a['f1'] and b['precision'] is not None
                  and (a['precision'] is None or b['precision'] >= a['precision'])
                  and b['recall'] >= a['recall'] and b['accuracy'] >= a['accuracy'])
        if passed:
            saved[str(p)] = model
        consumed.update(s['key'] for s in fit+test)
        out.update(train=len(fit), test=len(test), old=a, new=b)
        out['pass'] = passed
        out['reason'] = 'F1 提升，其余指标未下降' if passed else (
            'F1 未提高，保留原版' if b['f1'] <= a['f1'] else '部分指标下降，保留原版')
    progress('整理盲测记录', 98)
    return dict(models=saved, used=sorted(consumed), results=results)

