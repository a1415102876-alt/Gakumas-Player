import random
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from monitor import _simplify  # noqa: E402


def interpolate(keys, t):
    pairs = list(zip(keys[0::2], keys[1::2]))
    if t <= pairs[0][0]:
        return pairs[0][1]
    for (t0, v0), (t1, v1) in zip(pairs, pairs[1:]):
        if t <= t1:
            return v0 + (v1 - v0) * (t - t0) / (t1 - t0)
    return pairs[-1][1]


class SimplifyTests(unittest.TestCase):
    def test_slow_ramp_after_a_flat_stretch_keeps_its_corners(self):
        times = [i / 30 for i in range(30 * 150)]
        values = [0.294 if t < 34.333 else 0.547 if t > 140.267 else 0.294 + (t - 34.333) / (140.267 - 34.333) * 0.253
                  for t in times]
        keys = _simplify(times, values)
        self.assertLess(len(keys) // 2, 8)
        self.assertAlmostEqual(interpolate(keys, 60.0), values[1800], places=3)

    def test_every_sample_stays_within_tolerance(self):
        rng = random.Random(7)
        times = [i / 30 for i in range(900)]
        values, value = [], 0.0
        for i in range(900):
            if i % 97 == 0:
                value += rng.choice([-1.0, 1.0])  # steps
            value += rng.uniform(-0.002, 0.002)
            values.append(value)
        keys = _simplify(times, values)
        self.assertLess(len(keys) // 2, len(values))
        for t, v in zip(times, values):
            # 1e-3 tolerance plus the output rounding (times to 1e-4 s, values to 1e-5).
            self.assertLessEqual(abs(interpolate(keys, t) - v), 1.05e-3)


if __name__ == "__main__":
    unittest.main()
