"""Isolated dispatch and lifecycle tests with numerical fixtures, never field accuracy."""
import datetime as dt
from pathlib import Path
import secrets
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch

sys.path[:0]=[str(Path(__file__).resolve().parents[1]),str(Path(__file__).resolve().parent)]
import server
import learn_fit


class Jobs(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.store=server.Store(tmp.name)
        self.task=self.store.learning
        self.addCleanup(self.task.close)
        self.cookie=self.store.call('setup',dict(name='主管',code=self.store.setup_code,
                               password=secrets.token_hex(16)),'')['_cookie']

    def act(self,action,**args):
        return self.store.call('learning',dict(action=action,args=args),self.cookie)

    def seed(self, count=16):
        pending=[]
        for i in range(count):
            bid=secrets.token_hex(16)
            photos=[]
            for y in (0,1,0):
                h=secrets.token_hex(32)
                correct=bool(y)
                result=dict(project=6,title='核对用数值向量',alert=True,blocked=False,x=[1,y,y,y,y,0,0,0,0,0])
                photos.append(dict(name=h[:10]+'.jpg',hash=h,t=len(photos),cam='东门',results=[result]))
                row=dict(batch=bid,project=6,hash=h,label='correct' if correct else 'false')
                if len(photos)==3:pending.append(row)
            self.store.call('patrol',dict(id=bid,name='隔离测试',captured=str(dt.date(2024,1,1)+dt.timedelta(days=i)),
                             projects=[6],items=photos,events=1,elapsed=150), self.cookie)
            for photo,label in zip(photos,['false','correct']):
                self.act('feedback',batch=bid,project=6,hash=photo['hash'],label=label)
        return pending

    def wait(self):
        self.task.running.join(12)
        self.assertFalse(self.task.running.is_alive())
        return self.act('status')

    def test_schedule_once_and_source_after_withdrawal(self):
        pending=self.seed()
        self.act('schedule',enabled=True,hour=2)
        self.task.now=lambda:server.now()[:10]+' 02:10:00'
        self.task.check_schedule()
        state=self.wait()
        self.assertEqual(state['active'],'V0')
        self.assertEqual(state['history'][0]['status'],'candidate')
        self.act('dismiss',id='V1')
        self.task.check_schedule()
        self.assertEqual(len(self.act('status')['history']),1)
        with self.store.connect() as db:
            rows=self.task.snapshot(db)
        db.close()
        for r in rows:
            self.act('feedback',batch=r['batch'],hash=r['hash'],project=6,label='undo')
        for row in pending:
            self.act('feedback',**row)
        current=self.act('status')
        self.assertEqual(current['counts']['total'],len(pending))
        self.assertEqual(current['ready'][5]['fresh'],0)
        self.assertFalse(current['ready'][5]['ready'])

    def test_pause_resume_cancel(self):
        self.seed()
        gate=threading.Event()
        started=threading.Event()
        fit=learn_fit.train
        def wait_first(*args):
            started.set()
            if not gate.wait(12):raise RuntimeError('test timeout')
            return fit(*args)
        with patch.object(learn_fit,'train',wait_first):
            try:
                self.act('train')
                self.assertTrue(started.wait(3))
                self.assertEqual(self.act('pause')['job']['state'],'paused')
                self.assertEqual(self.act('resume')['job']['state'],'running')
                self.act('cancel')
            finally:gate.set()
            state=self.wait()
        self.assertEqual(state['history'],[])
        self.assertEqual(state['active'],'V0')
        self.assertTrue(state['ready'][5]['ready'])

    def test_validation_and_roles(self):
        with self.assertRaises(server.Reject):self.act('train')
        with self.assertRaises(server.Reject):self.act('schedule',enabled=True,hour=24)
        for role in ('operator','reviewer','viewer'):
            key=secrets.token_hex(16)
            self.store.call('createUser',dict(name=role,role=role,password=key),self.cookie)
            token=self.store.call('login',dict(name=role,password=key),'')['_cookie']
            for action in ('train','schedule','publish','rollback','cancel','dismiss'):
                with self.assertRaises(server.Reject) as ex:
                    self.store.call('learning',dict(action=action,args={}),token)
                self.assertEqual(ex.exception.status,403)
        self.assertTrue(server.verify_file(self.store.dbfile))


if __name__=='__main__':
    unittest.main()

