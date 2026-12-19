"""平安街区值班备份，离线只读检查与不覆盖恢复。Python 3.10+，标准库。"""
from __future__ import annotations

import argparse
from contextlib import closing, suppress
from dataclasses import dataclass
import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import sqlite3
import stat
import sys
import tempfile

sys.dont_write_bytecode = True
import server


class RecoveryError(Exception):
    """Only fixed, non-sensitive messages are shown by the CLI."""


def ensure(test, message):
    if not test:
        raise RecoveryError(message)


@dataclass(frozen=True)
class Check:
    sha256: str
    version: int
    accounts: int
    records: int
    screenshots: int
    entries: int
    separate_review: bool


def _plain(path: Path, *, new=False) -> Path:
    # lstat each existing component BEFORE resolving any symlink or directory junction.
    ensure(".." not in path.parts and not path.drive.startswith("\\\\"),
           "请指定本地绝对路径或不含上级跳转的相对路径。")
    path = path.absolute()
    ensure(not path.drive.startswith("\\\\"), "请勿使用共享路径。")
    for index in range(2, len(path.parts) + 1):
        current = Path(*path.parts[:index])
        if os.name == "nt":
            ensure(":" not in current.name and not current.name.endswith((" ", "."))
                   and not current.is_reserved(), "文件或目录名称不合法。")
        if new and index == len(path.parts):
            ensure(not os.path.lexists(current), "目标已存在，请指定尚未创建的新目录。")
            continue
        flags = current.lstat()
        ensure(not stat.S_ISLNK(flags.st_mode) and not (getattr(flags, "st_file_attributes", 0)
               & stat.FILE_ATTRIBUTE_REPARSE_POINT), "请使用真实本地路径，不接受链接或重解析点。")
        if index < len(path.parts):
            ensure(stat.S_ISDIR(flags.st_mode), "路径的上级必须是已有目录。")
    ensure(len(path.parts) > 1, "不能指定磁盘根目录。")
    return path


def _source(path: Path):
    state = path.lstat()
    ensure(stat.S_ISREG(state.st_mode), "请选择一个普通的静态备份文件。")
    # A snapshot made by SQLite backup() is self-contained. Never ignore pending pages.
    # A read-only check by earlier server versions can leave an empty WAL and
    # its transient SHM index. Only an empty WAL can be ignored with immutable.
    for suffix in ("-wal", "-journal", "-shm"):
        side = path.with_name(path.name + suffix)
        try:
            info = side.lstat()
        except FileNotFoundError:
            continue
        ensure(stat.S_ISREG(info.st_mode) and not (getattr(info, "st_file_attributes", 0)
               & stat.FILE_ATTRIBUTE_REPARSE_POINT) and (suffix == "-shm" or (suffix == "-wal" and info.st_size == 0)),
               "检测到数据库旁文件异常或未合并日志。请使用独立备份，切勿删除旁文件。")
    return state.st_dev, state.st_ino, state.st_size, state.st_mtime_ns


def _digest(file, dest=None):
    digest = hashlib.sha256()
    with file.open("rb") as src:
        for block in iter(lambda: src.read(1024 * 1024), b""):
            digest.update(block)
            if dest is not None:
                dest.write(block)
    return digest.hexdigest()


def _match(expected, actual):
    ensure(isinstance(expected, str) and re.fullmatch("[a-fA-F0-9]{64}", expected),
           "请填写备份时独立留存的 64 位 SHA-256 摘要。")
    ensure(hmac.compare_digest(expected.lower(), actual), "备份摘要不一致，已停止。请核对文件和独立留存的摘要。")


def _schema(db, version):
    ensure(version in (0, server.SCHEMA_VERSION), "备份版本不兼容，请使用对应版本复验。")
    tables = {
        "accounts": "name role salt pwh enabled",
        "records": "id dupe day body",
        "audit": "seq at actor action detail obj payload prev hash",
        "sqlite_sequence": "name seq",
    }
    indexes = {"dates", "audit_obj_seq", "audit_policy", "audit_day"}
    triggers = {}
    if version == server.SCHEMA_VERSION:
        tables["guard_state"] = "singleton head fingerprint dirty"
        indexes.update(("audit_actor_action", "audit_detail_action"))
        triggers = dict(server.GUARD_TRIGGERS)
    message = "数据库结构不匹配或存在意外对象，请停止恢复。"
    for kind, name, sql in db.execute("SELECT type,name,sql FROM sqlite_master"):
        if kind == "table":
            ensure(name in tables and sql and sql.upper().startswith("CREATE TABLE "), message)
            expected = tables.pop(name)
            # Names originate exclusively in the static allow-list above.
            columns = " ".join(row[1] for row in db.execute("PRAGMA table_xinfo(" + name + ")"))
            ensure(columns == expected, message)
        elif kind == "index":
            ensure((not sql and name.startswith("sqlite_autoindex_")) or name in indexes, message)
        elif kind == "trigger":
            ensure(name in triggers and sql and sql == triggers.pop(name), message)
        else:
            raise RecoveryError(message)
    ensure(not tables and not triggers, message)


def _check_records(db):
    rows = pictures = 0
    invalid = "记录状态、证据格式或图片数量异常。"
    for (body,) in db.execute("SELECT body FROM records"):
        rec = json.loads(body)
        ensure(isinstance(rec, dict) and rec.get("demo") is False and type(rec.get("project")) is int
               and 1 <= rec["project"] <= 9 and isinstance(rec.get("log"), list), invalid)
        current = "待复核"
        for action in rec["log"]:
            ensure(isinstance(action, dict) and action.get("from") == current and
                   action.get("to") in server.TRANSITIONS[current], invalid)
            current = action["to"]
        ensure(rec.get("status") == current, invalid)
        if rec["project"] in (4,6,8):
            server.day(rec.get("date"))
            server.clock(rec.get("time"))
            if rec["project"] == 8:
                server.activation(rec,rec["time"])
        server.jpeg(rec.get("image"), 1_100_000)
        context = rec.get("context", [])
        ensure(isinstance(context, list) and len(context) == (11 if rec["project"] == 4 else 0), invalid)
        for picture in context:
            ensure(isinstance(picture, dict), invalid)
            server.jpeg(picture.get("image"), 125_000)
        if context:
            times = [server.clock(p.get("time")) for p in context]
            ensure(times == sorted(set(times)) and times[5] == rec.get("time"), invalid)
        if "clips" in rec:
            clips=server.validate_clips(rec["clips"],rec)
            ensure(clips==rec["clips"], invalid)
            pictures += len(clips)
        pictures += 1 + len(context)
        rows += 1
    return rows, pictures


def _verify(file: Path, expected=None) -> Check:
    before = _source(file)
    checksum = _digest(file)
    if expected is not None:
        _match(expected, checksum)
    with closing(sqlite3.connect(file.as_uri() + "?mode=ro&immutable=1", uri=True)) as db:
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA query_only=ON")
        db.execute("PRAGMA trusted_schema=OFF")
        db.execute("PRAGMA temp_store=MEMORY")
        if hasattr(db, "setlimit"):
            db.setlimit(sqlite3.SQLITE_LIMIT_LENGTH, 8_000_000)
        version = db.execute("PRAGMA user_version").fetchone()[0]
        _schema(db, version)
        ensure(db.execute("PRAGMA integrity_check").fetchone()[0] == "ok",
               "SQLite 完整性检查未通过。")
        ensure(server.integrity(db), "审计链、记录摘要或账号校验未通过。")
        count = admins = 0
        for name, role, salt, pwh, enabled in db.execute("SELECT name,role,salt,pwh,enabled FROM accounts"):
            ensure(role in server.ROLES and server.name_of(name) == name and enabled in (0, 1)
                   and isinstance(salt, bytes) and len(salt) == 16 and isinstance(pwh, bytes)
                   and len(pwh) == 32, "账号角色或凭据格式错误。")
            count += 1
            admins += int(enabled == 1 and role == "admin")
        ensure(admins > 0, "备份中没有可用的管理员账号。")
        separate = server.separate_review(db)
        ensure(not separate or server.reviewer_count(db) >= 2, "无法满足交叉复核的人数要求。")
        records, pictures = _check_records(db)
        entries = db.execute("SELECT COUNT(*) FROM audit").fetchone()[0]
        ensure(entries > 0, "缺少审计历史。")
    ensure(_source(file) == before, "检查期间文件发生变化，请重新选取静态备份。")
    return Check(checksum, version, count, records, pictures, entries, separate)


def verify(file, expected=None) -> Check:
    source = _plain(Path(file))
    ensure(source.name.lower() != "duty.sqlite3", "请使用管理员导出的独立备份，不要直接使用运行库。")
    return _verify(source, expected)


def restore(file, target, expected) -> Check:
    ensure(expected is not None, "恢复前须提供备份时独立留存的 SHA-256。")
    destination = _plain(Path(target), new=True)
    source = _plain(Path(file))
    checked = verify(source, expected)
    stamp = _source(source)
    # mkdir is exclusive even when somebody else creates the same directory mid-check.
    destination.mkdir(mode=0o700, exist_ok=False)
    staged = None
    published = False
    try:
        with tempfile.NamedTemporaryFile(dir=destination, prefix=".restore-", delete=False) as output:
            staged = Path(output.name)
            _match(checked.sha256, _digest(source, output))
            output.flush()
            os.fsync(output.fileno())
        ensure(stamp == _source(source), "复制期间源文件发生变化，停止恢复。")
        ensure(_verify(staged, expected) == checked, "恢复副本校验不一致。")
        ensure(set(destination.iterdir()) == {staged}, "目标目录已被其他程序写入，停止恢复。")
        final = destination / "duty.sqlite3"
        # No overwrite, including a concurrent create after validation.
        if os.name == "nt":
            os.rename(staged, final)
            staged = None
        else:
            os.link(staged, final)
        published = True
        return checked
    finally:
        if staged is not None:
            with suppress(OSError):
                staged.unlink()
        if not published:
            with suppress(OSError):
                destination.rmdir()


class _CLI(argparse.ArgumentParser):
    def error(self, message):
        raise RecoveryError("参数有误。运行 python -B recovery.py --help 查看命令。")


def main(argv=None):
    try:
        cli = _CLI(prog="recovery.py", description="检查独立备份，或恢复到新的本机目录。不会启动服务。")
        tasks = cli.add_subparsers(dest="action", required=True)
        for op, label in (("verify", "离线只读检查"), ("restore", "复验并恢复到新目录")):
            command = tasks.add_parser(op, help=label)
            command.add_argument("backup", type=Path, help="管理员创建的独立 SQLite 备份文件")
            command.add_argument("--sha256", required=op == "restore", help="备份时独立保存的 SHA-256")
            if op == "restore":
                command.add_argument("--target", type=Path, required=True, help="上级已存在、目录本身尚不存在")
        args = cli.parse_args(argv)
        if args.action == "restore":
            result = restore(args.backup, args.target, args.sha256)
            print("副本恢复成功，源文件与副本一致。尚未启动服务。")
        else:
            result = verify(args.backup, args.sha256)
            print("内部检查通过。" + ("独立摘要一致。" if args.sha256
                  else "未核对外部摘要，请在创建备份时单独保管以下摘要。"))
        print("SHA-256", result.sha256)
        print(f"账号 {result.accounts} · 记录 {result.records} · 截图 {result.screenshots} · 审计 {result.entries}")
        print("交叉复核" + ("已启用" if result.separate_review else "未启用"))
        if result.version == 0:
            print("旧版备份不含账号完整性锚点，须与原岗位清单另行核实。")
        return 0
    except RecoveryError as exc:
        print("未通过。" + str(exc), file=sys.stderr)
    except OSError:
        print("未通过。请检查文件、上级目录、空间、写入权限及目标是否已存在。", file=sys.stderr)
    except (server.Reject, sqlite3.Error, ValueError, KeyError, TypeError, OverflowError,
            AttributeError, IndexError, RecursionError, MemoryError):
        print("未通过。文件损坏、不受支持或业务内容不完整。请保留原件。", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())
