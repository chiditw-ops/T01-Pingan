"""Optional loopback-only tensor calls. No JPEG, source names or model paths in requests."""
import threading,sys
from functools import lru_cache
from http.cookies import SimpleCookie
from pathlib import Path
from urllib.parse import urlsplit
WINDOW=threading.BoundedSemaphore(2)
SHAPES={'points':('float32',[1,3,256,256]),'density':('float32',[1,3,512,512]),'yolox':('float32',[1,3,640,640]),'pose':('int32',[1,192,192,3]),'clip':('float32',[1,3,224,224]),'crowd':('float32',[1,3,640,640])}
@lru_cache(maxsize=1)
def available():
    if Path(sys.executable).parent.resolve()!=Path(__file__).resolve().parent/'native'/'python':return False
    try:
        from native import engine
        return True
    except Exception as exc:
        print('本机加速不可用，改用浏览器离线模式。',type(exc).__name__,file=sys.stderr,flush=True)
        return False
def preload(names=('yolox','clip','crowd','pose')):
    if not available():return
    def load():
        from native.engine import warm
        print('就绪模型',list(warm(names)),flush=True)
    threading.Thread(target=load,daemon=True).start()
def compute(req):
    from math import prod
    h=req.headers
    def fail(code):
        req.close_connection=True
        if code in (403,429) and req.client_address[0]=='127.0.0.1' and not any(k in h for k in ('Expect','Transfer-Encoding')):
            size=h.get('Content-Length','')
            if len(size)<=7 and size.isascii() and size.isdecimal() and h.get_all('Content-Length')==[size] and int(size)<=4*3*640*640:
                old=req.connection.gettimeout()
                try:
                    req.connection.settimeout(.5)
                    req.rfile.read(int(size))
                except OSError:pass
                finally:req.connection.settimeout(old)
        return req.send_data(code,b'{}')
    kind=req.path.removeprefix('/api/vision/')
    if not available() or kind not in SHAPES:return fail(404)
    expected='127.0.0.1:'+str(req.server.server_port)
    if req.client_address[0]!='127.0.0.1' or h.get_all('Host')!=[expected] or h.get_all('Origin')!=['http://'+expected] or h.get_all('X-JA')!=['1']:return fail(403)
    cookie=SimpleCookie()
    try:
        cookie.load(h.get('Cookie',''))
        session=req.server.store.call('session',{},cookie['ja_duty'].value)
        if (session.get('user') or {}).get('role') not in ('admin','operator','reviewer'):return fail(403)
    except Exception:return fail(403)
    dtype,shape=SHAPES[kind]
    fmt=h.get_all('X-T01-Pixels')
    pixels=(fmt==['rgb8'] and kind=='crowd') or (fmt==['bgr8'] and kind=='yolox')
    if fmt and not pixels:return fail(400)
    n=(1 if pixels else 4)*prod(shape)
    if h.get_all('Content-Length')!=[str(n)] or 'Transfer-Encoding' in h or h.get_content_type()!='application/octet-stream':return fail(400)
    if not WINDOW.acquire(False):return fail(429)
    try:
        data=req.rfile.read(n)
        if len(data)!=n:return fail(400)
        from native import engine
        if pixels:
            result=engine.run_pixels(kind,data)
        else:
            result,odims=engine.run(kind,dtype,shape,data)
        return req.send_data(200,result,'application/octet-stream')
    except (BrokenPipeError,ConnectionResetError,TimeoutError):return
    except Exception as exc:
        print('Inference unavailable:',kind,type(exc).__name__,file=sys.stderr)
        return fail(503)
    finally:WINDOW.release()
def flags(req):
    native=available() and req.client_address[0]=='127.0.0.1' and req.headers.get('Host')=='127.0.0.1:'+str(req.server.server_port)
    return req.send_data(200,('window.T01Native='+str(native).lower()+';window.T01Compact=1;').encode('ascii'),'text/javascript')
