"""Run with the bundled native/python/python.exe -B. No database or network."""
import unittest,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from unittest.mock import patch

import numpy as np
from native import engine


class CompactInputTests(unittest.TestCase):
    def test_exact_planes(self):
        planes = np.arange(3 * 640 * 640, dtype=np.uint8)
        for name in ("crowd", "yolox"):
            expected = planes.astype(np.float32)
            if name == "crowd":
                expected /= np.float32(255)
            with patch.object(engine, "_predict") as predict:
                predict.return_value = np.zeros(engine._SPECS[name][2], dtype="<f4")
                actual = engine.run_pixels(name, planes.tobytes())
                np.testing.assert_array_equal(predict.call_args.args[1].reshape(-1), expected)
                if name == "yolox":
                    self.assertEqual(actual, bytes(4))
                else:
                    self.assertEqual(actual, bytes(300 * 5 * 4))

    def test_sparse_records(self):
        values = np.random.default_rng(4).random((1, 8400, 85), dtype=np.float32)
        values[0, :4, 4] = [0, .00999, .01, .055]
        with patch.object(engine, "_predict", return_value=values):
            packed = np.frombuffer(engine.run_pixels("yolox", bytes(3 * 640 * 640)), dtype="<f4")
        idx = np.flatnonzero(values[0, :, 4] >= .01)
        self.assertEqual(packed[0], len(idx))
        np.testing.assert_array_equal(packed[1::86], idx)
        np.testing.assert_array_equal(packed[1:].reshape(-1, 86)[:, 1:], values[0, idx])

    def test_reject_bad_inputs(self):
        for name, payload in (("clip", bytes(224 * 224 * 3)), ("crowd", b""),
                              ("yolox", bytes(3 * 640 * 640 + 1)), ("unknown", b"")):
            with self.assertRaises(ValueError):
                engine.run_pixels(name, payload)


if __name__ == "__main__":
    unittest.main()

