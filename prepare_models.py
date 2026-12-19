"""Restore exact local inference files. No application data is read."""
import argparse
import base64
import hashlib
import urllib.request
import subprocess
import sys
import tempfile
from pathlib import Path

PET_SOURCE = "https://huggingface.co/Awiros/crowd-counting-and-localization/resolve/b5e482a0108b1a9a1051078141fedc95446eb96b/PET_Finetuned.safetensors"


def convert_pet(checkpoint):
    with tempfile.TemporaryDirectory() as work:
        source = Path(work) / "PET_Finetuned.safetensors"
        target = Path(work) / "points.onnx"
        if checkpoint is None:
            with urllib.request.urlopen(PET_SOURCE, timeout=300) as response:
                data = response.read(224692941)
            if len(data) != 224692940:
                raise ValueError("Incomplete PET download. Try --pet-checkpoint with the full safetensors file.")
            source.write_bytes(data)
        else:
            source = checkpoint
        subprocess.run([sys.executable, "-B", str(Path(__file__).with_name("convert_pet.py")),
                        str(source.resolve()), str(target)], check=True)
        return target.read_bytes()


MODELS = [
    ('density', 'https://huggingface.co/mlboydaisuke/DM-Count-Crowd-OpenVINO/resolve/9a1d62c34612539efea53085f65144205908656d/dmcount.onnx', '3e5a6c65a35f68f3115b23483f07cd7f0c1e7ad3c87db39638f1184852d96197', 86040413, b'window.weight64.density="', b'";\n'),
    ('points', None, 'd3c80c3141e4541ed116cc1bde72b258d7065324514ae73eb63f8db08f154c6a', 49207072, b'window.weight64.points="', b'";\n'),
    ('yolox', 'https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_s.onnx', 'c5c2d13e59ae883e6af3b45daea64af4833a4951c92d116ec270d9ddbe998063', 35858002, b"window.weight64.yolox='", b"';"),
    ('crowd', 'https://huggingface.co/tinylens/head-detector-small/resolve/c9ec90d7414daf7e2453577437ccd18dd392ae4d/onnx/model.onnx', '8dffb3ac35dbad63bb6eabb574baab29b46ab2af7c526d4583d15975fe39cee7', 17973091, b"window.weight64.crowd='", b"';"),
    ('clip', 'https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/main/onnx/vision_model_quantized.onnx', '583fd1110a514667812fee7d684952aaf82a99b959760c8d7dca7e0ab9839299', 89117001, b"window.weight64.clip='", b"';\n"),
    ('pose', 'https://huggingface.co/Xenova/movenet-singlepose-lightning/resolve/main/onnx/model.onnx', '1ad4f8d6c2f776a9967db3993c9ca740bc350104f9d37c151dc183fc29a464ad', 9413268, b"window.weight64=window.weight64||{};window.weight64.pose='", b"';"),
    ('wasm', 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/ort-wasm-simd-threaded.wasm', '71aef04959c5c1b6de461b6538e2058e306610034a85aad2742d0c7fd4533fe4', 11210254, b"window.weight64.wasm='", b"';"),
]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--from-dir", type=Path, help="offline model directory containing bundled JS or <name>.onnx and wasm.wasm")
    parser.add_argument("--pet-checkpoint", type=Path, help="local PET_Finetuned.safetensors instead of downloading it")
    options = parser.parse_args()
    dest = Path(__file__).resolve().parent / "T01" / "model"
    for name, url, expected, size, prefix, suffix in MODELS:
        target = dest / (name + ".js")
        if name == "points" and (options.pet_checkpoint or not options.from_dir):
            data = convert_pet(options.pet_checkpoint)
        elif options.from_dir:
            wrapped = options.from_dir / target.name
            if wrapped.exists():
                content = wrapped.read_bytes()
                if not content.startswith(prefix) or not content.endswith(suffix):
                    raise ValueError("Unexpected file structure for " + name)
                data = base64.b64decode(content[len(prefix):-len(suffix)], validate=True)
            else:
                data = (options.from_dir / (name + (".wasm" if name == "wasm" else ".onnx"))).read_bytes()
        else:
            with urllib.request.urlopen(url, timeout=120) as response:
                data = response.read(size + 1)
        if len(data) != size or hashlib.sha256(data).hexdigest() != expected:
            raise ValueError("Wrong version or incomplete download for " + name)
        tmp = target.with_suffix(".js.part")
        tmp.write_bytes(prefix + base64.b64encode(data) + suffix)
        tmp.replace(target)
        print(name, expected, "OK")


if __name__ == "__main__":
    main()
