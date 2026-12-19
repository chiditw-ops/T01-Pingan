"""Local v3.5 auxiliary-photo contract and clean backup checks."""
import hashlib,secrets,sys,tempfile,unittest
from pathlib import Path
sys.dont_write_bytecode=True
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import server, recovery
from test_server import PHOTO, sample
def clip(t='15:00:05',label='局部核对',image=PHOTO):
    return dict(time=t,label=label,image=image)
def obj(n,clips):
    extras=dict(manualActivation=True,windowFrom='14:59',windowTo='15:05') if n==8 else {}
    return sample(project=n,clips=clips,**extras)
class Evidence(unittest.TestCase):
    def test_reject_incompatible_or_corrupt(self):
        for n,frames in [(5,[clip()]),(6,[]),(6,[clip()]*7),(6,[clip('15:00:04')]),(6,[clip(label='')]),(6,[clip(image='invalid')]),(8,[clip('14:58:57'),clip()]),(8,[clip('15:00:06')]),(8,[clip(),clip()]),(8,[clip('15:00:03')])]:
            with self.subTest(n=n),self.assertRaises(server.Reject):
                server.validate_record(obj(n,frames),'验收')
    def test_legacy_and_overnight(self):
        self.assertNotIn('clips',server.validate_record(sample(project=6),'验收'))
        v=obj(8,[clip('14:58:59'),clip()])
        v.update(windowFrom='22:00',windowTo='15:01')
        self.assertEqual(server.validate_record(v,'验收')['clips'],v['clips'])
    def test_backup_originals(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);store=server.Store(root/'qa')
            pw=secrets.token_urlsafe(18)
            token=store.call('setup',dict(name='测试甲',password=pw,code=store.setup_code),'')['_cookie']
            for n,frames in [(6,[clip(label='长刀疑似 · 67%')]),(8,[clip('14:59:53'),clip('14:59:59'),clip()])]:
                store.call('submit',dict(record=obj(n,frames)),token)
            name=store.call('backup',{},token)['file']
            f=store.folder/'backups'/name; sha=hashlib.sha256(f.read_bytes()).hexdigest()
            self.assertEqual(recovery.verify(f,sha).screenshots,6)
            recovery.restore(f,root/'restored',sha)
            copy=server.Store(root/'restored')
            who=copy.call('login',dict(name='测试甲',password=pw),'')['_cookie']
            rows=copy.call('list',{},who)['records']
            self.assertEqual(len(rows),2)
            for row in rows:
                self.assertNotIn('clips',row);self.assertNotIn('image',row)
                media=copy.call('evidence',dict(id=row['id']),who)['evidence']
                self.assertEqual(row['clipCount'],1 if row['project']==6 else 3)
                self.assertEqual(len(media['clips']),row['clipCount'])
                for part in media['clips']:self.assertEqual(part['image'],PHOTO)
if __name__=='__main__':unittest.main(verbosity=2)
