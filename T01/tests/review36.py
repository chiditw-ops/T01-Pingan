"""Isolated duty evidence, receipt, handoff and rollback checks. No live data."""
import hashlib,secrets,sys,tempfile,unittest
from pathlib import Path
sys.dont_write_bytecode=True
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import server,recovery
from test_server import PHOTO,sample
from evidence35 import clip,obj

def pack(n):
    if n==4:
        return sample(project=4,context=[dict(time='15:00:%02d'%i,image=PHOTO) for i in range(11)])
    if n==6:return obj(n,[clip(label='局部图 72%')])
    return obj(n,[clip('14:59:53'),clip('14:59:59'),clip()])

class Handoff(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory();self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name);self.store=server.Store(self.root/'live')
        self.pw=secrets.token_urlsafe(16)
        self.login=dict(name='验证甲',password=self.pw)
        self.admin=self.store.call('setup',dict(**self.login,code=self.store.setup_code),'')['_cookie']
    def test_handoff(self):
        call=self.store.call
        second=call('login',self.login,'')['_cookie']
        saved=[]
        for n in (4,6,8):
            with self.subTest(n=n):
                x=call('submit',dict(record=pack(n)),self.admin)['record']
                rid=x['id']
                arg=dict(id=rid,version=0,target='已确认',note='交接核对')
                images=call('evidence',dict(id=rid),self.admin)['evidence']
                with self.assertRaises(server.Reject) as missing:call('transition',arg,second)
                self.assertEqual(missing.exception.status,409)
                self.assertEqual(images,call('evidence',dict(id=rid),second)['evidence'])
                result=call('transition',arg,second)['record']
                self.assertNotIn('image',result)
                self.assertEqual(result['status'],'已确认')
                self.assertEqual(result,call('list',dict(date=x['date']),second)['records'][0])
                if n==4:self.assertEqual(result['contextTimes'],[p['time'] for p in images['context']])
                else:self.assertEqual(result['clipIndex'],[dict(time=p['time'],label=p['label']) for p in images['clips']])
                saved.append((result,images))
        if len(saved)!=3:return
        b=self.store.folder/'backups'/call('backup',{},self.admin)['file']
        sha=hashlib.sha256(b.read_bytes()).hexdigest()
        checked=recovery.restore(b,self.root/'copy',sha)
        self.assertEqual((checked.records,checked.screenshots),(3,18))
        copy=server.Store(self.root/'copy')
        tok=copy.call('login',self.login,'')['_cookie']
        rows=copy.call('list',dict(date=server.now()[:10]),tok)['records']
        self.assertEqual(rows,[x for x,p in reversed(saved)])
        for rec,pics in saved:self.assertEqual(copy.call('evidence',dict(id=rec['id']),tok)['evidence'],pics)
    def test_overnight(self):
        x=obj(8,[clip('01:00:00'),clip('23:10:00')])
        x.update(windowFrom='23:00',windowTo='02:00',time='23:10:00')
        with self.assertRaises(server.Reject):server.validate_record(x,'测试')
        x['clips'][0]['time']='23:09:48'
        self.assertEqual(server.validate_record(x,'测试')['clips'],x['clips'])

if __name__=='__main__':unittest.main(verbosity=2)
