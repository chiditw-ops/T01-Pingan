"""HTTPS tests with a disposable loopback certificate. Never binds a LAN address."""
import http.client
import json
from pathlib import Path
import secrets
import shutil
import ssl
import subprocess
import sys
import tempfile
import threading
import unittest

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import mobile
import server as duty
from test_server import sample


def create_test_identity(folder):
    cert = folder / "localhost.pem"
    key = folder / "temp.key"
    if shutil.which("pwsh"):
        # Create in memory, no installation in the machine or user's trust store.
        source = r"""
$ErrorActionPreference='Stop'
$rsa=[Security.Cryptography.RSA]::Create(2048)
$req=[Security.Cryptography.X509Certificates.CertificateRequest]::new(
    'CN=Loopback Test',$rsa,[Security.Cryptography.HashAlgorithmName]::SHA256,
    [Security.Cryptography.RSASignaturePadding]::Pkcs1)
$san=[Security.Cryptography.X509Certificates.SubjectAlternativeNameBuilder]::new()
$san.AddIpAddress([Net.IPAddress]::Loopback)
$req.CertificateExtensions.Add($san.Build())
$cert=$req.CreateSelfSigned([DateTimeOffset]::UtcNow.AddMinutes(-5),[DateTimeOffset]::UtcNow.AddHours(1))
[IO.File]::WriteAllText((Join-Path (Get-Location) 'localhost.pem'),$cert.ExportCertificatePem())
[IO.File]::WriteAllText((Join-Path (Get-Location) 'temp.key'),$rsa.ExportPkcs8PrivateKeyPem())
$cert.Dispose()
$rsa.Dispose()
"""
        subprocess.run(["pwsh","-NoProfile","-NonInteractive","-Command",source], cwd=folder,
                       check=True, timeout=30)
    elif shutil.which("openssl"):
        subprocess.run(["openssl","req","-x509","-newkey","rsa:2048","-nodes","-days","1",
                        "-subj","/CN=Loopback Test","-addext","subjectAltName=IP:127.0.0.1",
                        "-keyout",str(key),"-out",str(cert)],check=True,timeout=30,
                       stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    else:
        raise unittest.SkipTest("Test certificate generation requires PowerShell 7.2+ or OpenSSL.")
    return cert, key


class MobileTests(unittest.TestCase):
    def test_network_policy(self):
        self.assertEqual(mobile.addresses("127.0.0.1", []), {"127.0.0.1"})
        self.assertEqual(mobile.addresses("192.168.8.12", ["192.168.8.14"]),
                         {"192.168.8.12","192.168.8.14"})
        for pair in [("0.0.0.0",[]),("localhost",[]),("127.0.0.1",["10.1.1.1"]),
                     ("192.168.8.12",[]),("192.168.8.12",["192.168.8.0/24"]),
                     ("10.0.0.4",["192.0.2.3"]),("::",[]),("169.254.1.1",[])]:
            with self.assertRaises(ValueError):
                mobile.addresses(*pair)

    def test_script_guard(self):
        for source in ["",mobile.GUARD + mobile.GUARD]:
            with self.assertRaises(ValueError):
                mobile.script_for_origin("https://127.0.0.1",source)
        out = mobile.script_for_origin("https://192.168.1.2:8742",(duty.ROOT/"access.js").read_text('utf8'))
        self.assertIn(b'location.origin!=="https://192.168.1.2:8742"',out)
        self.assertIn(b'!window.isSecureContext',out)
        self.assertNotIn(mobile.GUARD.encode(),out)

    def test_directory_lock(self):
        with tempfile.TemporaryDirectory() as td:
            with mobile.lock_folder(td):
                with self.assertRaises(OSError):
                    with mobile.lock_folder(Path(td)):
                        self.fail("second process lock accepted")
                child = subprocess.run([sys.executable,"-B","-c",
                    "import sys,mobile\ntry:\n with mobile.lock_folder(sys.argv[1]): sys.exit(1)\nexcept OSError: sys.exit(0)",td],
                    cwd=duty.ROOT, timeout=10)
                self.assertEqual(child.returncode,0)
            with mobile.lock_folder(td):
                pass

    def test_tls_and_roles(self):
        with tempfile.TemporaryDirectory(prefix="ja_https_") as td:
            folder = Path(td)
            cert, key = create_test_identity(folder)
            data = folder / "db"
            with self.assertRaises(ssl.SSLCertVerificationError):
                mobile.tls_for("127.0.0.2",cert,key,cert)
            def serve():
                return mobile.serve(data,"127.0.0.1",0,[],cert,key,cert)
            store = duty.Store(data)
            with self.assertRaises(ValueError):
                with serve():
                    self.fail("missing administrator")
            password, other = secrets.token_hex(19), secrets.token_hex(19)
            user = dict(name="test_admin",password=password)
            result = store.call("setup",dict(**user,code=store.setup_code),"")
            store.call("createUser",dict(name="test_view",role="viewer",password=other),result["_cookie"])
            with serve() as srv:
                ctx=ssl.create_default_context(cafile=cert)
                th=threading.Thread(target=srv.serve_forever,args=(0.03,),daemon=True)
                th.start()
                try:
                    self.assertFalse(srv.verify_request(None,("192.168.8.14",1234)))
                    def request(path, data=None, token="", status=200, **extra):
                        c=http.client.HTTPSConnection("127.0.0.1",srv.server_port,timeout=9,context=ctx)
                        try:
                            headers={"Host":srv.authority,"X-JA":"1","Origin":srv.origin,
                                     "Content-Type":"application/json","Cookie":token}
                            headers.update(extra)
                            c.request("GET" if data is None else "POST",path,
                                      None if data is None else json.dumps(data).encode(),headers)
                            rsp=c.getresponse()
                            payload=rsp.read()
                            self.assertEqual(rsp.status,status,path)
                            self.assertEqual(rsp.getheader("Cache-Control"),"no-store")
                            return (payload if data is None else json.loads(payload)),rsp.getheader("Set-Cookie","")
                        finally:
                            c.close()
                    self.assertIn(srv.origin.encode(),request("/access.js")[0])
                    self.assertIn(b'app-v4.js',request("/")[0])
                    client = request("/app-v4.js")[0]
                    self.assertIn(srv.origin.encode(),client)
                    self.assertNotIn(mobile.GUARD.encode(),client)
                    self.assertIn(b"!window.isSecureContext",client)
                    request("/",Host="localhost",status=403)
                    request("/api/login",user,status=403,Origin="http://"+srv.authority)
                    request("/api/login",user,status=403,**{"X-JA":"0"})
                    request("/api/setup",{},status=403)
                    request("/api/list",{},status=401)
                    _, cookie = request("/api/login",user)
                    for marker in ("__Host-ja_mobile=", "Secure","HttpOnly","SameSite=Strict","Path=/"):
                        self.assertIn(marker,cookie)
                    token=cookie.split(";",1)[0]
                    rec=request("/api/submit",{"record":sample()},token)[0]["record"]
                    viewer=request("/api/login",dict(name="test_view",password=other))[1].split(";",1)[0]
                    self.assertEqual(request("/api/list",{},viewer)[0]["records"][0]["id"],rec["id"])
                    request("/api/transition",{},viewer,status=403)
                    request("/api/transition",dict(id=rec["id"],version=0,target="已确认",note="回环复测"),token)
                    self.assertEqual(request("/api/list",{},viewer)[0]["records"][0]["status"],"已确认")
                    self.assertTrue(request("/api/audit",{},token)[0]["valid"])
                    self.assertTrue(request("/api/backup",{},token)[0]["file"])
                    self.assertIn("Max-Age=0",request("/api/logout",{},token)[1])
                    request("/api/list",{},token,status=401)
                finally:
                    srv.shutdown()
                    th.join(timeout=4)
            self.assertTrue(duty.verify_file(data/"duty.sqlite3"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
