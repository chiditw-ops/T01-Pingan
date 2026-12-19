"""平安街区 · 可选 HTTPS 值班入口。仅接受明确配置的 IPv4 设备。"""
from __future__ import annotations

import argparse
import contextlib
from http.cookies import SimpleCookie, CookieError
from http.server import ThreadingHTTPServer
import ipaddress
import json
import os
from pathlib import Path
import re
import sqlite3
import socketserver
import ssl
import sys
import threading
import server as duty

LOOPBACK = "127.0.0.1"
PRIVATE = tuple(ipaddress.IPv4Network(x) for x in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"))
COOKIE = "__Host-ja_mobile"
GUARD = """if(location.hostname!=='127.0.0.1')throw Error('只允许通过 127.0.0.1 访问本机值班系统。');"""


@contextlib.contextmanager
def lock_folder(folder):
    """One server per duty directory. The OS releases the lock even after an interrupted process."""
    folder = Path(folder).resolve()
    folder.mkdir(parents=True, mode=0o700, exist_ok=True)
    with open(folder / ".duty.lock", "a+b") as f:
        f.seek(0)
        try:
            if os.name == "nt":
                import msvcrt
                # Windows permits locking beyond EOF, including an empty file.
                msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(f.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as exc:
            raise OSError("无法锁定值班目录。请先关闭使用相同目录的服务，再检查目录权限。") from exc
        try:
            yield
        finally:
            if os.name == "nt":
                f.seek(0)
                msvcrt.locking(f.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                fcntl.flock(f.fileno(), fcntl.LOCK_UN)


def addresses(bind, allowed):
    """Strict literals only. No DNS, wildcard networks, external aliases or forwarded IPs."""
    def private(value):
        try:
            ip = ipaddress.IPv4Address(value)
        except ValueError as exc:
            raise ValueError("仅接受单个 IPv4 地址，不接受主机名、通配符或网段。") from exc
        if value != str(ip) or not any(ip in network for network in PRIVATE):
            raise ValueError("共享服务只能使用指定的内网 IPv4 地址。")
        return str(ip)
    if bind == LOOPBACK:
        if allowed:
            raise ValueError("仅本机模式不可设置手机来源。")
        return frozenset([LOOPBACK])
    host = private(bind)
    approved = frozenset(private(x) for x in allowed)
    if not approved - {host}:
        raise ValueError("共享前请用 --allow 明确指定手机当前的内网地址。")
    return approved | {host}


def script_for_origin(origin, source):
    if source.count(GUARD) != 1:
        raise ValueError("登录脚本版本不匹配，已停止启动。请使用同一版本完整包。")
    guard = ("if(!window.isSecureContext||location.origin!==" + json.dumps(origin) +
             ")throw Error('请使用管理员提供的受信任 HTTPS 值班入口。');")
    return source.replace(GUARD, guard).replace("本机值班系统", "内网值班系统").replace(
        "本机服务", "值班服务").replace("本机账号", "值班账号").replace(
        "仅在本机保存。", "仅保存在值班电脑。").encode("utf-8")


def tls_for(bind, cert, key, ca=None):
    """Verify chain, validity and IP SAN entirely in memory before opening any port."""
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    context.load_cert_chain(certfile=cert, keyfile=key, password=lambda: "")
    client = ssl.create_default_context(cafile=ca)
    client.hostname_checks_common_name = False
    ci, co, si, so = [ssl.MemoryBIO() for _ in range(4)]
    c = client.wrap_bio(ci, co, server_hostname=bind)
    s = context.wrap_bio(si, so, server_side=True)
    # The peer's trust anchor is set by the operator or platform. Never weaken verification.
    for _ in range(12):
        for endpoint, outgoing, peer_input in ((c, co, si), (s, so, ci)):
            try:
                endpoint.do_handshake()
                if endpoint is c:
                    return context
            except ssl.SSLWantReadError:
                pass
            if outgoing.pending:
                peer_input.write(outgoing.read())
    raise ValueError("TLS 预检未完成，未启用共享。")


class MobileHandler(duty.Handler):
    # Flush headers and small JSON responses together before TLS shutdown.
    wbufsize = 65536

    def host(self):
        return (isinstance(self.connection, ssl.SSLSocket) and
                self.headers.get_all("Host") == [self.server.authority] and
                self.client_address[0] in self.server.approved)

    def send_header(self, keyword, value):
        # Keep inherited response headers; HTTPS sessions use an independent host-bound cookie.
        if keyword.lower() == "set-cookie":
            token = value.split(";", 1)[0].partition("=")[2]
            value = (COOKIE + "=" + token + "; Secure; HttpOnly; SameSite=Strict; Path=/" +
                     ("" if token else "; Max-Age=0"))
        super().send_header(keyword, value)

    def do_GET(self):
        if not self.host() or not re.fullmatch(r"/[A-Za-z0-9./_-]*(?:\?[^#]*)?", self.path):
            return self.send_data(403, b"{}")
        if self.path.split("?", 1)[0] == "/access.js":
            return self.send_data(200, self.server.access_js, "text/javascript")
        if self.path.split("?", 1)[0] == "/app-v4.js":
            return self.send_data(200, self.server.client_bundle, "text/javascript")
        return super().do_GET()

    def do_POST(self):
        try:
            headers = self.headers
            allowed = (self.host() and headers.get_all("Origin") == [self.server.origin] and
                       headers.get_all("X-JA") == ["1"])
            # A reset with unread request bytes can truncate an otherwise complete 403
            # on Windows. Consume only a bounded, unambiguous frame. Untrusted data is
            # never decoded or dispatched. Limit time spent draining a rejected POST.
            duty.require(len(headers.get_all("Content-Length", [])) == 1 and
                         "Transfer-Encoding" not in headers)
            length = int(headers["Content-Length"])
            duty.require(0 < length <= duty.MAX_BODY, "提交内容过大或为空", 413)
            if not allowed:
                self.connection.settimeout(2)
            raw = self.rfile.read(length)
            duty.require(allowed, "请从已授权的 HTTPS 入口操作。", 403)
            duty.require(len(raw) == length, "请求不完整")
            duty.require(headers.get_content_type() == "application/json" and
                         len(headers.get_all("Content-Type", [])) == 1 and
                         len(headers.get_all("Cookie", [])) <= 1)
            duty.require(re.fullmatch(r"/api/[a-zA-Z]+", self.path), "未找到操作", 404)
            op = self.path[5:]
            duty.require(op != "setup", "共享模式不可初始化管理员。", 403)
            args = json.loads(raw.decode("utf-8"))
            cookies = SimpleCookie(headers.get("Cookie", ""))
            token = cookies[COOKIE].value if COOKIE in cookies else ""
            result = self.server.store.call(op, args, token)
            replacement = result.pop("_cookie", None)
            self.send_data(200, duty.dump(dict(ok=True, **result)).encode(), token=replacement)
        except duty.Reject as exc:
            self.send_data(exc.status, duty.dump(dict(ok=False, error=exc.msg)).encode())
        except (TypeError, ValueError, KeyError, RecursionError, CookieError):
            self.send_data(400, duty.dump(dict(ok=False, error="内容格式有误，未保存")).encode())
        except (BrokenPipeError, ConnectionAbortedError, ConnectionResetError):
            pass
        except (OSError, sqlite3.Error):
            self.send_data(503, duty.dump(dict(ok=False, error="服务暂不可用，请重新核对值班库。")).encode())

class MobileServer(ThreadingHTTPServer):
    daemon_threads = False
    allow_reuse_address = False

    def server_bind(self):
        # Bind the literal address without reverse DNS lookup.
        socketserver.TCPServer.server_bind(self)
        self.server_name, self.server_port = self.server_address[:2]

    def verify_request(self, request, client_address):
        return client_address[0] in self.approved

    def process_request(self, request, client_address):
        if not self.slots.acquire(blocking=False):
            self.shutdown_request(request)
            return
        try:
            super().process_request(request, client_address)
        except BaseException:
            self.slots.release()
            raise

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.slots.release()

    def finish_request(self, request, client_address):
        request.settimeout(10)
        try:
            with self.tls.wrap_socket(request, server_side=True) as stream:
                try:
                    super().finish_request(stream, client_address)
                finally:
                    # Send close_notify before TCP teardown. The peer may already
                    # have closed once it received the Content-Length bytes.
                    with contextlib.suppress(OSError):
                        stream.settimeout(1)
                        stream.unwrap().close()
        except (ssl.SSLError, TimeoutError, ConnectionError):
            pass


@contextlib.contextmanager
def serve(folder, bind, port, allow, cert, key, ca=None):
    approved = addresses(bind, allow)
    if not isinstance(port, int) or not (1 <= port <= 65535 or (port == 0 and bind == LOOPBACK)):
        raise ValueError("端口号应在 1 至 65535 之间。")
    tls = tls_for(bind, cert, key, ca)
    folder = Path(folder).resolve()
    db = folder / "duty.sqlite3"
    if not db.is_file():
        raise ValueError("请先在单机版初始化管理员，并使用相同数据目录。")
    source = (duty.ROOT / "access.js").read_text("utf-8")
    with lock_folder(folder):
        if not duty.verify_file(db):
            raise ValueError("值班库校验失败或没有启用的管理员，未启动服务。")
        store = duty.Store(folder)
        if store.setup_code is not None:
            raise ValueError("管理员尚未初始化。")
        with MobileServer((bind, port), MobileHandler, bind_and_activate=False) as server:
            server.server_bind()
            authority = bind if server.server_port == 443 else f"{bind}:{server.server_port}"
            server.authority = authority
            server.origin = "https://" + authority
            server.access_js = script_for_origin(server.origin, source)
            # The page requests the combined script. Apply the exact same trusted-origin
            # check there, and fail at startup on a mismatched client version.
            bundle = duty.browser_files()["app-v4.js"][0].decode("utf8")
            server.client_bundle = script_for_origin(server.origin, bundle)
            server.tls = tls
            server.approved = approved
            server.slots = threading.BoundedSemaphore(24)
            server.store = store
            server.server_activate()
            store.learning.start_scheduler()
            try:
                yield server
            finally:
                store.learning.close()


def main():
    parser = argparse.ArgumentParser(description="平安街区 · 受控内网 HTTPS 值班入口")
    parser.add_argument("--data", type=Path, default=duty.DEFAULT, help="单机值班数据目录")
    parser.add_argument("--bind", default=LOOPBACK, help="值班电脑的单个内网 IPv4，默认仅回环")
    parser.add_argument("--port", type=int, default=8742)
    parser.add_argument("--allow", action="append", default=[], help="一个授权设备的内网 IPv4，可重复指定")
    parser.add_argument("--cert", type=Path, required=True, help="PEM 服务器证书链，含绑定 IP 的 SAN")
    parser.add_argument("--key", type=Path, required=True, help="受限目录中的 PEM 私钥")
    parser.add_argument("--ca", type=Path, help="可选的单位根 CA 证书，仅供服务预检")
    args = parser.parse_args()
    with serve(args.data, args.bind, args.port, args.allow, args.cert, args.key, args.ca) as srv:
        print("平安街区 · HTTPS 值班入口", srv.origin + "/#10", flush=True)
        print("允许来源", "、".join(sorted(srv.approved)), flush=True)
        print("仅限受控内网。按 Ctrl+C 停止共享。", flush=True)
        try:
            srv.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    try:
        main()
    except duty.Reject as err:
        sys.exit(err.msg)
    except ssl.SSLCertVerificationError:
        sys.exit("服务器证书预检失败，请核对有效期、IP SAN、证书链和信任的根证书。")
    except ssl.SSLError:
        sys.exit("无法加载 TLS 证书或私钥，请检查 PEM 格式和配对关系。")
    except (OSError, sqlite3.Error, ValueError) as err:
        sys.exit("未启用共享服务。" + str(err))
