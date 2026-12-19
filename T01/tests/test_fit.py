"""Numerical fixtures only. These verify logic, not real image performance."""
import json
import math
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import learn_fit as fit


def fixtures(start=0, count=24, p=6, baseline='poor'):
    items = []
    for i in range(start, start + count):
        for truth in (0, 1):
            h = f'h{i}-{truth}'
            raw = {'perfect': bool(truth), 'silent': False, 'poor': not (truth and i % 5 == 0)}[baseline]
            signal = .89 if truth else .09
            items.append(dict(key=f'{h}:{p}', group=f'g{i}', hash=h, project=p, y=truth,
                              raw=raw, cam=fit.POINTS[i % 4],
                              x=[int(raw), signal, signal+.01, 1-signal, signal-.02, 0, (i%7)/7, .25, .5, .75]))
    return items


def run(data, models=None, used=None):
    return fit.train(data, models or {}, used or set(), lambda *_: None)


class FitTests(unittest.TestCase):
    def test_empty_or_small(self):
        empty = run([])
        self.assertEqual(empty['used'], [])
        self.assertEqual(empty['models'], {})
        self.assertEqual(len(empty['results']), 6)
        self.assertFalse(any(r['ready'] for r in fit.readiness(fixtures(count=11), set())))
        self.assertTrue(fit.readiness(fixtures(count=12), set())[5]['ready'])
        self.assertFalse(fit.readiness([dict(s, group='same') for s in fixtures()], set())[5]['ready'])
        self.assertFalse(fit.readiness([s for s in fixtures() if s['y']], set())[5]['ready'])

    def test_offline_progress_metrics_and_roundtrip(self):
        data = fixtures(count=60)
        log = []
        out = fit.train(data, {}, set(), lambda stage, n: log.append(n))
        self.assertEqual(sorted(log), log)
        self.assertGreater(len(log), 15)
        self.assertEqual(json.loads(json.dumps(out, allow_nan=False)), out)
        self.assertEqual(run(data[::-1]), out)
        r = out['results'][5]
        self.assertTrue(r['pass'])
        self.assertGreater(r['new']['f1'], r['old']['f1'])
        self.assertEqual(r['test'], 40)
        self.assertEqual(r['train'], 80)
        self.assertEqual(set(out['used']), {v['key'] for v in data})
        self.assertFalse(any(a['pass'] for a in out['results'][:5]))
        for x in data:
            score, alert = fit.predict(out['models']['6'], x)
            self.assertTrue(0 <= score <= 1 and math.isfinite(score))
            self.assertEqual(alert, bool(x['y']))

    def test_no_reuse_even_after_same_group_additions(self):
        data = fixtures()
        first = run(data)
        used = set(first['used'])
        same = [dict(r, group='g1') for r in fixtures(100, 22)]
        self.assertFalse(fit.readiness(data + same, used)[5]['ready'])
        extra = fixtures(200, 8)
        res = run(data + same + extra, first['models'], used)
        self.assertLessEqual(res['results'][5]['test'], len(extra))
        self.assertEqual(res['results'][5]['new']['f1'], 1)
        self.assertFalse(res['results'][5]['pass'])
        self.assertEqual(res['models'], first['models'])
        self.assertFalse(fit.readiness(data + same + extra, set(res['used']))[5]['ready'])

    def test_holdout_not_used_to_train_or_choose_threshold(self):
        data = fixtures()
        group_map, seen = fit._sets(data, set())
        _, hold = fit._plan(6, group_map[6], seen)
        self.assertGreaterEqual(len(hold), 2)
        with patch.object(fit, '_fit', wraps=fit._fit) as hook:
            run(data)
            training = hook.call_args.args[1]
        self.assertTrue(set(s['group'] for s in training).isdisjoint(hold))
        self.assertEqual(len(training) + len([s for s in data if s['group'] in hold]), len(data))

    def test_undefined_precision_and_perfect_baseline(self):
        result = run(fixtures(baseline='silent'))['results'][5]
        self.assertIsNone(result['old']['precision'])
        self.assertTrue(result['pass'])
        result = run(fixtures(baseline='perfect'))
        self.assertFalse(result['results'][5]['pass'])
        self.assertEqual(result['models'], {})
        with patch.object(fit, 'predict', return_value=(0., False)):
            result = run(fixtures())['results'][5]
        self.assertIsNone(result['new']['precision'])
        self.assertFalse(result['pass'])

    def test_cancel_input_checks_and_independent_projects(self):
        def cancel(_stage, progress):
            if progress > 3:
                raise InterruptedError()
        with self.assertRaises(InterruptedError):
            fit.train(fixtures(p=1), {}, set(), cancel)
        a = fixtures()
        bad = dict(a[0], x=[float('nan')]*10)
        model = run(a)['models']['6']
        for row in [bad, dict(a[0], project=1)]:
            with self.assertRaises(ValueError):
                fit.predict(model, row)
        fresh = fixtures(60, 16, p=3)
        result = run(a + fresh)
        self.assertEqual(set(result['models']), {'3', '6'})
        self.assertEqual(result['models']['6'], model)


if __name__ == '__main__':
    unittest.main(verbosity=2)

