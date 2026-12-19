"""Regression tests for the local duty server. Run python -B tests/test_server.py.
Each test owns its temporary SQLite database and a transient loopback port.
"""
import base64
from concurrent.futures import ThreadPoolExecutor
import contextlib
from http.client import HTTPConnection
import json
from pathlib import Path
import secrets
import sqlite3
import sys
import tempfile
import threading
import time
import unittest

sys.dont_write_bytecode=True
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import server as app

# A solid, 4 x 4 blue JPEG. No personal information or external asset.
PHOTO = 'data:image/jpeg;base64,'+(
    '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/'
    '2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAEAAQDASIAAhEBAxEB/'
    '8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAABf/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AI8AqLf/2Q==')

def sample(**changes):
    data=dict(project=1,cam='东门',date='2020-05-16',time='15:00:05',demo=False,
              title='合成图单元测试',detail='只验证复核流程',image=PHOTO,originHash='a'*64)
    data.update(changes)
    return data

class DutyServer(unittest.TestCase):
    def setUp(self):
        folder=tempfile.TemporaryDirectory(prefix='T01-test-')
        self.addCleanup(folder.cleanup)
        self.folder=Path(folder.name)
        self.httpd=app.serve(self.folder/'试验库',0)
        self.store=self.httpd.store
        self.port=self.httpd.server_port
        self.thread=threading.Thread(target=self.httpd.serve_forever,args=(.03,),daemon=True)
        self.thread.start()
        self.addCleanup(self.stop)
        self.password=secrets.token_hex(13)

    def stop(self):
        self.httpd.shutdown()
        self.thread.join(timeout=5)
        self.httpd.server_close()

    def raw(self,action,payload=None,cookie='',extra=None):
        conn=HTTPConnection('127.0.0.1',self.port,timeout=12)
        headers={'Origin':'http://127.0.0.1:'+str(self.port),'Content-Type':'application/json',
                 'X-JA':'1','Cookie':cookie}
        headers.update(extra or {})
        data=payload if isinstance(payload,bytes) else json.dumps(payload if payload is not None else {}).encode()
        with contextlib.closing(conn):
            conn.request('POST','/api/'+action,body=data,headers=headers)
            resp=conn.getresponse()
            return resp.status,json.loads(resp.read().decode()),resp.getheader('Set-Cookie','')

    def post(self,op,args=None,cookie='',expect=200):
        code,result,header=self.raw(op,args,cookie)
        self.assertEqual(code,expect,(op,code,result.get('error')))
        self.assertEqual(result['ok'],expect==200)
        if op in ('setup','login') and expect==200:
            self.assertIn('HttpOnly',header)
            self.assertIn('SameSite=Strict',header)
            self.assertIn('Path=/api/',header)
            self.assertNotIn('_cookie',result)
            return header.partition(';')[0]
        return result

    def bootstrap(self):
        return self.post('setup',dict(name='管理员',password=self.password,code=self.store.setup_code))

    def create(self,admin,role):
        self.post('createUser',dict(name=role,role=role,password=self.password),admin)
        return self.post('login',dict(name=role,password=self.password))

    def submit(self,cookie,**changes):
        return self.post('submit',{'record':sample(**changes)},cookie)['record']

    def test_cross_review_policy(self):
        admin=self.bootstrap()
        a=dict(note="班组制度演练",enabled=True)
        self.post('reviewPolicy',a,admin,409)
        other=self.create(admin,'reviewer')
        one=self.submit(admin)
        self.post('reviewPolicy',a,other,403)
        self.post('reviewPolicy',dict(enabled=True,note=" "),admin,400)
        self.post('reviewPolicy',a,admin)
        self.post('reviewPolicy',a,admin,409)
        self.post('setEnabled',dict(enabled=False,name='reviewer'),admin,409)
        self.assertTrue(self.post('list',cookie=other)['separate'])
        arg=dict(id=one['id'],version=0,target='已确认',note='已核对')
        self.post('evidence',dict(id=one['id']),admin)
        self.post('transition',arg,admin,403)
        self.post('transition',arg,other,409)
        self.post('evidence',dict(id=one['id']),other)
        self.post('evidence',dict(id=one['id']),other)
        reads=[r for r in self.post('audit',cookie=admin)['rows'] if r['action']=='调阅截图']
        self.assertEqual(len(reads),2)
        self.assertTrue(all(r['detail']==one['id'] for r in reads))
        fresh=self.post('login',dict(name='reviewer',password=self.password))
        self.post('transition',arg,fresh,409)
        self.post('transition',arg,other)
        arg.update(version=1,target='已处置')
        self.post('transition',arg,admin,403)
        self.post('transition',arg,other)
        backup=self.store.folder/'backups'/self.post('backup',cookie=admin)['file']
        app.restore(backup,self.folder/'copy')
        db=app.Store(self.folder/'copy')
        with contextlib.closing(db.connect()) as conn:
            self.assertTrue(app.separate_review(conn))
        self.post('reviewPolicy',dict(enabled=False,note='交班结束'),admin)
        self.assertFalse(self.post('list',cookie=admin)['separate'])
        self.assertTrue(self.post('audit',cookie=admin)['valid'])

    def test_older_unresolved_records_remain_available(self):
        token=self.bootstrap()
        records=[self.submit(token,originHash=format(n,'064x')) for n in range(153)]
        self.assertEqual(len(self.post('list',cookie=token)['records']),153)
        def action(index,v,target):
            self.post('transition',dict(id=records[index]['id'],version=v,target=target,note='人工登记'),token)
        action(0,0,'已确认')
        action(1,0,'误报')
        action(2,0,'已确认')
        action(2,1,'已处置')
        recent=self.post('list',cookie=token)['records']
        self.assertEqual(len(recent),151)
        self.assertEqual(recent[-1]['id'],records[0]['id'])
        action(1,1,'待复核')
        self.assertEqual(len(self.post('list',cookie=token)['records']),152)
        self.assertEqual(len(self.post('list',{'date':records[0]['date']},token)['records']),153)

    def test_initialization_authentication_and_logout(self):
        self.assertTrue(self.post('session')['setup'])
        self.post('setup',dict(name='管理员',password=self.password,code='incorrect'),expect=403)
        self.post('setup',dict(name='管理员',password='tiny',code=self.store.setup_code),expect=400)
        token=self.bootstrap()
        self.assertEqual(self.post('session',cookie=token)['user']['role'],'admin')
        self.post('setup',dict(name='管理员',password=self.password,code='invalid'),expect=409)
        self.post('logout',cookie=token)
        self.post('list',cookie=token,expect=401)
        self.assertIsNone(self.post('session',cookie=token)['user'])
        self.assertFalse(self.post('session')['setup'])
        self.assertIsNone(app.Store(self.store.folder).setup_code)

    def test_role_matrix_and_ownership(self):
        admin=self.bootstrap()
        op=self.create(admin,'operator')
        view=self.create(admin,'viewer')
        rv=self.create(admin,'reviewer')
        for action in ('users','list','evidence','submit','transition','audit','export','backup'):
            self.post(action,expect=401)
        for session in (op,view,rv):
            for action in ('users','createUser','setEnabled','audit','backup','resetPassword'):
                self.post(action,cookie=session,expect=403)
        for session in (view,op):
            for action in ('transition','export'):
                self.post(action,cookie=session,expect=403)
        self.post('submit',{'record':sample()},view,403)
        rec=self.submit(op,submittedBy='伪造',status='已处置',log=[{'by':'伪造'}])
        self.assertEqual((rec['status'],rec['submittedBy'],rec['log']),('待复核','operator',[]))
        self.assertNotIn('originHash',self.post('list',cookie=view)['records'][0])
        changed=self.post('transition',dict(id=rec['id'],version=0,target='已确认',note='已经核对',by='伪造'),rv)
        self.assertEqual(changed['record']['log'][0]['by'],'reviewer')
        self.post('export',{'label':'模拟日报'},rv)
        audit=self.post('audit',cookie=admin)
        self.assertTrue(audit['valid'])
        self.assertNotIn(self.password,json.dumps(audit))
        self.assertNotIn('data:image',json.dumps(audit))

    def test_account_lifecycle(self):
        admin=self.bootstrap()
        self.post('setEnabled',dict(name='管理员',enabled=False),admin,400)
        self.post('createUser',dict(name='new',role='unknown',password=self.password),admin,400)
        first=self.create(admin,'operator')
        self.post('createUser',dict(name='operator',role='operator',password=self.password),admin,409)
        self.post('setEnabled',dict(name='operator',enabled=False),admin)
        self.post('list',cookie=first,expect=401)
        self.post('login',dict(name='operator',password=self.password),expect=401)
        self.post('setEnabled',dict(name='operator',enabled=True),admin)
        second=self.post('login',dict(name='operator',password=self.password))
        new=secrets.token_hex(15)
        self.post('resetPassword',dict(name='operator',password=new),admin)
        self.post('list',cookie=second,expect=401)
        third=self.post('login',dict(name='operator',password=new))
        self.post('password',dict(old=self.password,password=new),third,403)
        self.post('password',dict(old=new,password=self.password),third)
        self.post('list',cookie=third,expect=401)
        self.post('login',dict(name='operator',password=self.password))

    def test_absolute_and_inactive_expiry(self):
        for inactive,age in ((901,901),(10,28801)):
            cookie=self.bootstrap() if self.store.setup_code else self.post('login',dict(name='管理员',password=self.password))
            key=cookie.partition('=')[2]
            t=time.monotonic()
            with self.store.lock:self.store.sessions[key]=('管理员',t-inactive,t-age)
            self.post('list',cookie=cookie,expect=401)

    def test_repeated_failed_attempts(self):
        self.bootstrap()
        for _ in range(5):
            self.post('login',dict(name='管理员',password='wrong'),expect=401)
        self.post('login',dict(name='管理员',password=self.password),expect=429)

    def test_request_guards_and_recovery(self):
        for extra,status in (({'Origin':'null'},403),({'X-JA':''},403),({'Content-Type':'text/plain'},400)):
            self.assertEqual(self.raw('session',{},extra=extra)[0],status)
        for data,status in ((b'{"bad":',400),(b'[]',400),(b'',413),(b'\xff',400)):
            self.post('session',data,expect=status)
        self.post('invalid-action',expect=404)
        self.assertTrue(self.post('session')['setup'])
        for path,expected in (('/',200),('/index.html',200),('/server.py',404),('/duty.sqlite3',404)):
            with contextlib.closing(HTTPConnection('127.0.0.1',self.port,timeout=10)) as conn:
                conn.request('GET',path)
                response=conn.getresponse()
                self.assertEqual(response.status,expected)
                self.assertEqual(response.getheader('Cache-Control'),'no-store')
                self.assertEqual(response.getheader('X-Frame-Options'),'DENY')
                response.read()

    def test_record_validation_and_project_requirements(self):
        token=self.bootstrap()
        for bad in (dict(demo=True),dict(project=True),dict(project=10),dict(cam='无效'),
                    dict(date='2025-02-30'),dict(date='9999-12-31'),dict(time='24:60:10'),
                    dict(title=' '),dict(image='data:image/jpeg;base64,abcd'),dict(originHash='abc'),dict(originHash=''),dict(originHash=next(iter(app.FIXTURES))),
                    dict(project=8,manualActivation=True,windowFrom='17:00',windowTo='12:00'),dict(project=8,manualActivation=True),
                    dict(project=4,context=[]),dict(project=4,context=[dict(time='10:00:00',image=PHOTO)]),
                    dict(project=5,curve=[[10,-1]]),dict(project=8,manualActivation=False)):
            with self.subTest(fields=tuple(bad)):
                self.post('submit',{'record':sample(**bad)},token,400)
        self.assertFalse(self.post('list',cookie=token)['records'])
        for i in range(1,10):
            extra={4:{'context':[{'image':PHOTO,'time':'15:00:%02d'%v} for v in range(11)]},
                   5:{'curve':[[54000,2],[54005,6]]},8:{'manualActivation':True,'windowFrom':'14:00','windowTo':'15:00'}}.get(i,{})
            self.submit(token,project=i,**extra)
        self.assertEqual(len(self.post('list',cookie=token)['records']),9)

    def test_lightweight_and_evidence(self):
        token=self.bootstrap()
        self.post('submit',{'record':sample(project=4,context=[dict(time='15:00:05',image=PHOTO)])},token,400)
        context=[dict(time='15:00:%02d'%i,image=PHOTO) for i in range(11)]
        uneven=context[:-1]+[dict(time='15:00:15',image=PHOTO)]
        self.post('submit',{'record':sample(project=4,context=uneven)},token,400)
        rec=self.submit(token,project=4,context=context)
        for args in ({},{'date':rec['date']}):
            result=self.post('list',args,token)['records'][0]
            self.assertNotIn('image',result)
            self.assertNotIn('context',result)
            self.assertEqual(result['contextCount'],11)
        self.assertEqual(self.post('evidence',{'id':rec['id']},token)['evidence'],dict(image=PHOTO,context=context))
        self.post('evidence',{'id':'missing'},token,404)

    def test_review_states_duplicate_and_daily_history(self):
        token=self.bootstrap()
        rec=self.submit(token)
        self.post('submit',{'record':sample()},token,409)
        command=dict(id=rec['id'],version=0,target='已处置',note='模拟复核')
        self.post('transition',command,token,409)
        self.post('transition',{**command,'target':'已确认','note':' '},token,400)
        for i,state in enumerate(['已确认','已处置','待复核','误报','待复核']):
            result=self.post('transition',{**command,'version':i,'target':state},token)['record']
            self.assertEqual(result['status'],state)
            self.assertEqual(len(result['log']),i+1)
        for date,count in ((rec['date'],1),(app.now()[:10],1),('2019-01-01',0)):
            self.assertEqual(len(self.post('list',{'date':date},token)['records']),count)
        self.post('list',{'date':'2026-02-29'},token,400)

    def test_concurrent_reviews(self):
        token=self.bootstrap()
        rec=self.submit(token)
        def action(state):
            return self.raw('transition',dict(id=rec['id'],version=0,target=state,note='并发测试'),token)[0]
        with ThreadPoolExecutor(max_workers=2) as pool:
            self.assertEqual(sorted(pool.map(action,['已确认','误报'])),[200,409])
        self.assertEqual(len(self.post('list',cookie=token)['records'][0]['log']),1)
        self.assertTrue(self.post('audit',cookie=token)['valid'])

    def test_shared_setup_throttle(self):
        for i in range(5):
            self.post('setup',dict(name='试用'+str(i),password=self.password,code='wrong'),expect=403)
        self.post('setup',dict(name='换名',password=self.password,code=self.store.setup_code),expect=429)
        self.assertTrue(self.post('session')['setup'])

    def test_two_connections_cannot_overwrite_a_review(self):
        admin=self.bootstrap()
        rec=self.submit(admin)
        second=app.Store(self.store.folder)
        other=second.call('login',dict(name='管理员',password=self.password),'')['_cookie']
        barrier=threading.Barrier(2)
        def action(args):
            store,key,target=args
            barrier.wait(timeout=10)
            try:
                store.call('transition',dict(id=rec['id'],version=0,target=target,note='交接复核'),key)
                return 200
            except app.Reject as e:
                return e.status
        with ThreadPoolExecutor(max_workers=2) as pool:
            requests=[(self.store,admin.partition('=')[2],'误报'),(second,other,'已确认')]
            self.assertEqual(sorted(pool.map(action,requests)),[200,409])
        self.assertEqual(len(self.post('list',cookie=admin)['records'][0]['log']),1)
        self.assertTrue(app.verify_file(second.dbfile))

    def test_account_change_invalidates_other_connection(self):
        admin=self.bootstrap()
        rv=self.create(admin,'reviewer')
        second=app.Store(self.store.folder)
        key=second.call('login',dict(name='管理员',password=self.password),'')['_cookie']
        for enabled in (False,True):
            second.call('setEnabled',dict(name='reviewer',enabled=enabled),key)
        self.post('list',cookie=rv,expect=401)
        fresh=self.post('login',dict(name='reviewer',password=self.password))
        second.call('resetPassword',dict(name='reviewer',password=secrets.token_hex(12)),key)
        self.post('list',cookie=fresh,expect=401)
        self.assertTrue(self.post('audit',cookie=admin)['valid'])

    def test_live_changed_record_is_not_listed_or_reviewed(self):
        admin=self.bootstrap()
        rec=self.submit(admin)
        with contextlib.closing(self.store.connect()) as db,db:
            db.execute('UPDATE records SET day=?',('2000-01-01',))
        for op,body in [('list',{}),('evidence',{'id':rec['id']}),
                        ('transition',dict(id=rec['id'],target='已确认',version=0,note='复核')),
                        ('submit',{'record':sample(title='另一个时刻')}),('backup',{})]:
            with self.subTest(op=op):
                self.post(op,body,admin,409)
        self.assertFalse(self.post('audit',cookie=admin)['valid'])
        self.post('logout',cookie=admin)
        self.assertNotIn(admin.partition('=')[2],self.store.sessions)
        self.assertFalse(app.verify_file(self.store.dbfile))

    def test_role_change_and_missing_policy_tail_fail_closed(self):
        admin=self.bootstrap()
        self.create(admin,'reviewer')
        self.post('reviewPolicy',dict(enabled=True,note='两人核实'),admin)
        for idx,statement in enumerate((
            "UPDATE accounts SET role='admin' WHERE name='reviewer'",
            "UPDATE accounts SET pwh=zeroblob(32) WHERE name='reviewer'",
            "DELETE FROM audit WHERE seq=(SELECT max(seq) FROM audit)",
            "DELETE FROM guard_state",
            "DROP TRIGGER duty_accounts_update",
            "PRAGMA user_version=0",
            "PRAGMA user_version=999",
        )):
            with self.subTest(idx=idx):
                dest=self.folder/('副本'+str(idx))
                path=app.restore(self.store.dbfile,dest)
                with contextlib.closing(sqlite3.connect(path)) as db,db:
                    db.execute(statement)
                self.assertFalse(app.verify_file(path))
                with self.assertRaises(app.Reject):app.Store(dest)
        self.assertTrue(app.verify_file(self.store.dbfile))

    def test_v33_upgrade_preserves_records_and_review_policy(self):
        admin=self.bootstrap()
        rv=self.create(admin,'reviewer')
        self.post('reviewPolicy',dict(enabled=True,note='交叉复核'),admin)
        rec=self.submit(admin)
        self.post('evidence',dict(id=rec['id']),rv)
        self.post('transition',dict(id=rec['id'],target='已确认',version=0,note='已核对'),rv)
        for broken in (True,False):
            dest=self.folder/('兼容'+str(broken))
            path=app.restore(self.store.dbfile,dest)
            with contextlib.closing(sqlite3.connect(path)) as db,db:
                for trigger in app.GUARD_TRIGGERS:db.execute('DROP TRIGGER '+trigger)
                db.execute('DROP TABLE guard_state')
                db.execute('DROP INDEX audit_actor_action')
                db.execute('DROP INDEX audit_detail_action')
                db.execute('PRAGMA user_version=0')
                if broken:db.execute("UPDATE accounts SET role='admin' WHERE name='reviewer'")
                before=db.execute('SELECT seq,hash FROM audit ORDER BY seq').fetchall()
            self.assertEqual(app.verify_file(path),not broken)
            if broken:
                with self.assertRaises(app.Reject):app.Store(dest)
                with contextlib.closing(sqlite3.connect(path)) as db:
                    self.assertEqual(db.execute('PRAGMA user_version').fetchone()[0],0)
                    self.assertIsNone(db.execute("SELECT 1 FROM sqlite_master WHERE name='guard_state'").fetchone())
                continue
            upgraded=app.Store(dest)
            with contextlib.closing(sqlite3.connect(path)) as db:
                self.assertEqual(db.execute('PRAGMA user_version').fetchone()[0],app.SCHEMA_VERSION)
                self.assertTrue(app.integrity(db))
                self.assertEqual(db.execute('SELECT seq,hash FROM audit ORDER BY seq').fetchall(),before)
            login=upgraded.call('login',dict(name='管理员',password=self.password),'')['_cookie']
            result=upgraded.call('list',{},login)
            self.assertTrue(result['separate'])
            self.assertEqual((result['records'][0]['id'],result['records'][0]['status']),(rec['id'],'已确认'))
            with self.assertRaises(app.Reject) as error:
                upgraded.call('transition',dict(id=rec['id'],version=1,target='已处置',note='复核'),login)
            self.assertEqual(error.exception.status,403)
            self.assertIsNone(app.Store(dest).setup_code)

    def test_image_header_and_curve_time_validation(self):
        token=self.bootstrap()
        original=base64.b64decode(PHOTO.split(',')[1])
        marker=original.index(b'\xff\xc0')
        for data in (original[:2]+b'\xff'+bytes(100)+original[-2:],
                     original[:marker+5]+bytes(4)+original[marker+9:],
                     original[:marker+5]+b'\x7f\xff\x7f\xff'+original[marker+9:],
                     original[:marker+9]+original[-2:]):
            image='data:image/jpeg;base64,'+base64.b64encode(data).decode()
            self.post('submit',{'record':sample(image=image)},token,400)
        self.post('submit',{'record':sample(time='1５:00:05')},token,400)
        self.assertEqual(self.post('list',cookie=token)['records'],[])
        self.submit(token)

    def test_backup_restore_and_integrity(self):
        token=self.bootstrap()
        rec=self.submit(token)
        backup=self.store.folder/'backups'/self.post('backup',cookie=token)['file']
        self.assertTrue(app.verify_file(backup))
        dest=self.folder/'恢复试验'
        restored=app.restore(backup,dest)
        self.assertTrue(app.verify_file(restored))
        with self.assertRaises(app.Reject):app.restore(backup,dest)
        recovered=app.Store(dest)
        self.assertIsNone(recovered.setup_code)
        self.assertEqual(recovered.sessions,{})
        key=recovered.call('login',dict(name='管理员',password=self.password),'')['_cookie']
        listed=recovered.call('list',{},key)['records'][0]
        self.assertEqual(listed.pop('contextCount'),0)
        self.assertEqual({**listed,**recovered.call('evidence',{'id':rec['id']},key)['evidence']},rec)
        with contextlib.closing(sqlite3.connect(restored)) as db,db:
            db.execute('UPDATE records SET body=?',(json.dumps({**rec,'status':'误报'}),))
        self.assertFalse(app.verify_file(restored))
        with self.assertRaises(app.Reject):app.Store(dest)
        with self.assertRaises(app.Reject):app.restore(restored,self.folder/'不应生成')
        with contextlib.closing(sqlite3.connect(self.store.dbfile)) as db,db:
            db.execute("UPDATE audit SET detail='模拟损坏' WHERE seq=1")
        self.assertFalse(self.post('audit',cookie=token)['valid'])
        self.post('backup',cookie=token,expect=409)
        self.assertTrue(app.verify_file(backup))

if __name__=='__main__':unittest.main(verbosity=2)
