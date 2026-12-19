"""Offline CPU inference. The caller supplies already-preprocessed binary tensors."""
from __future__ import annotations

import base64
import hashlib
import logging
import math
import os
import re
from pathlib import Path
import threading

import numpy as np
import onnxruntime as ort

ort.disable_telemetry_events()
_ROOT = Path(__file__).resolve().parents[1] / "model"
_SPECS = {
    "points": ("float32", (1, 3, 256, 256), (1, 5120, 3), "d3c80c3141e4541ed116cc1bde72b258d7065324514ae73eb63f8db08f154c6a"),
    "density": ("float32", (1, 3, 512, 512), (1, 1, 64, 64),
                "3e5a6c65a35f68f3115b23483f07cd7f0c1e7ad3c87db39638f1184852d96197"),
    # input type, input dimensions, exposed output dimensions, SHA-256 of decoded ONNX
    "yolox": ("float32", (1, 3, 640, 640), (1, 8400, 85),
              "c5c2d13e59ae883e6af3b45daea64af4833a4951c92d116ec270d9ddbe998063"),
    "clip": ("float32", (1, 3, 224, 224), (1, 512),
             "583fd1110a514667812fee7d684952aaf82a99b959760c8d7dca7e0ab9839299"),
    "pose": ("int32", (1, 192, 192, 3), (1, 1, 17, 3),
             "1ad4f8d6c2f776a9967db3993c9ca740bc350104f9d37c151dc183fc29a464ad"),
    "crowd": ("float32", (1, 3, 640, 640), (1, 300, 5),
              "8dffb3ac35dbad63bb6eabb574baab29b46ab2af7c526d4583d15975fe39cee7"),
}
_INPUT_TYPES = {"tensor(float)": "float32", "tensor(int32)": "int32"}
_DTYPES = {"float32": np.dtype("<f4"), "int32": np.dtype("<i4")}
MAX_BYTES = max(4 * math.prod(spec[1]) for spec in _SPECS.values())
MAX_MODEL_SCRIPT = 128 * 1024 * 1024
_THREADS = min(6, max(1, (os.cpu_count() or 2) // 2))
_LOCK = threading.RLock()
# Two independent requests share read-only CPU sessions. Keep the
# serial path on smaller hosts, and never spin while waiting for a slot.
_INFERENCE_SLOTS = threading.BoundedSemaphore(2) if _THREADS == 6 else _LOCK
_SESSIONS = {}
_LOG = logging.getLogger(__name__)


def _spec(name):
    if type(name) is not str or name not in _SPECS:
        raise ValueError("不支持的模型")
    return _SPECS[name]


def _model_bytes(name):
    expected_hash = _spec(name)[3]
    path = _ROOT / (name + ".js")
    with path.open("rb") as stream:
        size = os.fstat(stream.fileno()).st_size
        if not 1000 <= size <= MAX_MODEL_SCRIPT:
            raise RuntimeError("模型文件长度异常")
        script = stream.read(size + 1)
    if len(script) != size:
        raise RuntimeError("模型文件正在更换")
    # Do not execute JavaScript, accept only the requested quoted assignment.
    prefix = rb"window\.weight64\." + name.encode("ascii") + rb"""\s*=\s*(["'])"""
    start = re.search(prefix, script[:384])
    if start is None:
        raise RuntimeError("模型赋值格式异常")
    end = script.rfind(start.group(1))
    if end <= start.end() or script[end + 1:].strip() not in (b";", b""):
        raise RuntimeError("模型数据不完整")
    model = base64.b64decode(memoryview(script)[start.end():end], validate=True)
    if hashlib.sha256(model).hexdigest() != expected_hash:
        raise RuntimeError("模型校验失败，请使用当前发布包中的模型")
    return model


def _shape_matches(shape, wanted):
    return (len(shape) == len(wanted)
            and all(not isinstance(n, int) or n == d for n, d in zip(shape, wanted)))


def _session(name):
    dtype, dims, outs, _ = _spec(name)
    with _LOCK:
        if name in _SESSIONS:
            return _SESSIONS[name]
        options = ort.SessionOptions()
        options.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
        options.intra_op_num_threads = _THREADS
        options.inter_op_num_threads = 1
        options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        options.add_session_config_entry("session.intra_op.allow_spinning", "0")
        options.add_session_config_entry("session.inter_op.allow_spinning", "0")
        session = ort.InferenceSession(_model_bytes(name), sess_options=options,
                                       providers=["CPUExecutionProvider"])
        inputs, outputs = session.get_inputs(), session.get_outputs()
        if (len(inputs) != 1 or _INPUT_TYPES.get(inputs[0].type) != dtype
                or not _shape_matches(inputs[0].shape, dims)):
            raise RuntimeError("模型输入信息与发布版本不一致")
        shapes = [(1, 300, 1), (1, 300, 4)] if name == "crowd" else [outs]
        if (len(outputs) != len(shapes)
                or any(x.type != "tensor(float)" or not _shape_matches(x.shape, shape)
                       for x, shape in zip(outputs, shapes))
                or (name == "crowd" and [x.name for x in outputs] != ["scores", "boxes"])):
            raise RuntimeError("模型输出信息与发布版本不一致")
        _SESSIONS[name] = session
        return session


def get_indices(name):
    """Return the first I/O names and the fixed shapes exposed on the wire."""
    dtype, dims, outs, _ = _spec(name)
    session = _session(name)
    return {
        "input": {"name": session.get_inputs()[0].name, "type": dtype, "dims": list(dims)},
        "output": {"name": session.get_outputs()[0].name, "type": "float32", "dims": list(outs)},
    }


def run(name, dtype, dims, data_bytes):
    """Validate before allocating model memory. Return (little-endian float32 bytes, dims)."""
    kind, shape, expected, _ = _spec(name)
    if (type(dtype) is not str or dtype != kind or type(dims) not in (list, tuple)
            or len(dims) != len(shape) or any(type(x) is not int for x in dims)
            or tuple(dims) != shape):
        raise ValueError("张量类型或维度无效")
    if (type(data_bytes) is not bytes or len(data_bytes) > MAX_BYTES
            or len(data_bytes) != 4 * math.prod(shape)):
        raise ValueError("张量字节数无效")
    a = np.frombuffer(data_bytes, dtype=_DTYPES[kind]).reshape(shape)
    if kind == "float32" and not np.isfinite(a).all():
        raise ValueError("张量含非有限数")
    if kind == "int32" and (a.min() < 0 or a.max() > 255):
        raise ValueError("姿态输入不在像素范围内")
    y = _predict(name, a, expected)
    return y.tobytes(order="C"), list(y.shape)


def run_pixels(name, data):
    """Exact planar bytes. YOLOX v1 sends only rows with objectness >= .01."""
    _, shape, expected, _ = _spec(name)
    if (name not in ("crowd", "yolox") or type(data) is not bytes
            or len(data) != math.prod(shape)):
        raise ValueError("像素格式无效")
    a = np.frombuffer(data, dtype=np.uint8).reshape(shape).astype(np.float32)
    if name == "crowd":
        a /= np.float32(255)
    y = _predict(name, a, expected)
    if name == "crowd":
        return y.tobytes(order="C")
    idx = np.flatnonzero(y[0, :, 4] >= np.float32(.01))
    # Count followed by (grid index, all 85 original floats) records.
    packed = np.empty(1 + 86 * len(idx), dtype="<f4")
    packed[0] = len(idx)
    records = packed[1:].reshape(-1, 86)
    records[:, 0] = idx
    records[:, 1:] = y[0, idx]
    return packed.tobytes()


def _predict(name, a, expected):
    # Session creation stays serialized. The HTTP service caps total in-flight
    # calls at two, even if more than one operator is connected.
    with _INFERENCE_SLOTS:
        session = _session(name)
        values = session.run(None, {session.get_inputs()[0].name: a})
    y = np.concatenate(values, axis=2) if name == "crowd" else values[0]
    if y.shape != expected or y.dtype != _DTYPES["float32"] or not np.isfinite(y).all():
        raise RuntimeError("推理返回值无效")
    return y


def warm(names):
    """Run one black-frame warm-up per requested model. Keep other models available on error."""
    if isinstance(names, str):
        names = [names]
    result = {}
    for name in names:
        try:
            kind, shape, _, _ = _spec(name)
            run(name, kind, shape, bytes(4 * math.prod(shape)))
            result[name] = get_indices(name)
        except Exception as exc:
            _LOG.warning("本机推理预热未完成 %s (%s)", name, type(exc).__name__)
    return result
