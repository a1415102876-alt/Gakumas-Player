import json
import math
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from effects import compact, world_transform  # noqa: E402


def key(time, value, in_slope=0.0, out_slope=0.0):
    return {"time": time, "value": value, "inSlope": in_slope, "outSlope": out_slope}


class CompactTest(unittest.TestCase):
    def test_min_max_curve_keeps_keys_and_writes_steps_as_null(self):
        curve = {"minMaxState": 1, "scalar": 2.0, "minScalar": 0.5,
                 "maxCurve": {"m_Curve": [key(0, 1, 0, math.inf), key(1, 0, -math.inf, 0)], "m_PreInfinity": 2, "m_PostInfinity": 1},
                 "minCurve": {"m_Curve": []}}
        out = compact(curve)
        self.assertEqual(out["m"], 1)
        self.assertEqual(out["max"], {"k": [[0, 1, 0.0, None], [1, 0, None, 0.0]], "pre": 2, "post": 1})
        self.assertIsNone(out["min"])
        json.dumps(out, allow_nan=False)

    def test_gradient_key_times_are_normalised(self):
        color = {"r": 1, "g": 0, "b": 0, "a": 1}
        gradient = {"m_Mode": 0, "m_NumColorKeys": 2, "m_NumAlphaKeys": 2, "ctime0": 0, "ctime1": 65535,
                    "atime0": 0, "atime1": 32767, "key0": color, "key1": {**color, "a": 0.5}}
        out = compact({"minMaxState": 1, "minColor": color, "maxColor": color, "maxGradient": gradient, "minGradient": gradient})
        self.assertEqual(out["gmax"]["c"], [[0.0, 1, 0, 0], [1.0, 1, 0, 0]])
        self.assertAlmostEqual(out["gmax"]["a"][1][0], 0.5, places=4)

    def test_world_transform_composes_parents_first(self):
        half_turn_y = [0.0, 1.0, 0.0, 0.0]
        chain = [{"position": [1, 0, 0], "rotation": [0, 0, 0, 1], "scale": [1, 1, 1]},
                 {"position": [0, 2, 0], "rotation": half_turn_y, "scale": [2, 2, 2]}]
        out = world_transform(chain)
        for got, want in zip(out["position"], [-2, 2, 0]):
            self.assertAlmostEqual(got, want, places=5)
        self.assertEqual(out["scale"], [2, 2, 2])


if __name__ == "__main__":
    unittest.main()
