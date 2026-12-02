import math
import struct
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from anim_clip import Clip, crc32, parse_streamed  # noqa: E402


def streamed_words(frames):
    """frames: [(time, [(curve, c0, c1, c2, c3), ...]), ...] -> uint32 words."""
    data = b""
    for time, keys in frames:
        data += struct.pack("<fi", time, len(keys))
        for index, c0, c1, c2, c3 in keys:
            data += struct.pack("<iffff", index, c0, c1, c2, c3)
    return list(struct.unpack(f"<{len(data) // 4}I", data))


def clip_tree(streamed_frames, streamed_count, dense=None, constants=(), bindings=()):
    dense = dense or {"m_CurveCount": 0, "m_FrameCount": 0, "m_SampleArray": [], "m_SampleRate": 30.0, "m_BeginTime": 0.0}
    return {
        "m_Name": "test",
        "m_SampleRate": 30.0,
        "m_MuscleClip": {
            "m_StartTime": 0.0, "m_StopTime": 2.0,
            "m_Clip": {"data": {
                "m_StreamedClip": {"data": streamed_words(streamed_frames), "curveCount": streamed_count},
                "m_DenseClip": dense,
                "m_ConstantClip": {"data": list(constants)},
            }},
        },
        "m_ClipBindingConstant": {"genericBindings": [
            {"path": p, "attribute": a, "typeID": t, "customType": 0, "script": {"m_FileID": 0, "m_PathID": 0}}
            for p, a, t in bindings
        ]},
    }


class StreamedTests(unittest.TestCase):
    def test_cubic_segments_hold_until_next_key_of_same_curve(self):
        curves = parse_streamed(streamed_words([
            (0.0, [(0, 0.0, 0.0, 2.0, 1.0), (1, 0.0, 0.0, 0.0, 5.0)]),   # curve0: 1 + 2t, curve1: 5
            (1.0, [(0, 1.0, 0.0, 0.0, 3.0)]),                            # curve0 from t=1: 3 + dt^3
        ]), 2)
        self.assertAlmostEqual(curves[0].evaluate(0.5), 2.0)
        self.assertAlmostEqual(curves[0].evaluate(1.0), 3.0)
        self.assertAlmostEqual(curves[0].evaluate(1.5), 3.125)
        self.assertAlmostEqual(curves[1].evaluate(1.5), 5.0)
        self.assertAlmostEqual(curves[0].evaluate(-1.0), 1.0, msg="before the first key clamps to the first segment start")

    def test_infinite_sentinel_key_time_does_not_explode(self):
        curves = parse_streamed(streamed_words([(-math.inf, [(0, 9.0, 9.0, 9.0, 4.0)])]), 1)
        self.assertAlmostEqual(curves[0].evaluate(10.0), 4.0)


class ClipTests(unittest.TestCase):
    def test_bindings_take_curves_in_order_streamed_dense_constant(self):
        focal = crc32("m_FocalLength")
        tree = clip_tree(
            streamed_frames=[(0.0, [(i, 0.0, 0.0, 0.0, float(i)) for i in range(8)])],
            streamed_count=8,
            dense={"m_CurveCount": 1, "m_FrameCount": 3, "m_SampleArray": [10.0, 20.0, 30.0], "m_SampleRate": 2.0, "m_BeginTime": 0.0},
            constants=(1.0, 1.0, 1.0),
            bindings=[(0, 1, 4), (0, 2, 4), (0, focal, 20), (0, 777, 114), (0, 3, 4)],
        )
        clip = Clip(tree)
        self.assertFalse(clip.curve_mismatch)
        self.assertEqual([b.curve_count for b in clip.bindings], [3, 4, 1, 1, 3])
        position = clip.binding(4, "localPosition")
        self.assertEqual(clip.evaluate(position, 0.0), [0.0, 1.0, 2.0])
        rotation = clip.evaluate(clip.binding(4, "localRotation"), 0.0)
        self.assertAlmostEqual(sum(v * v for v in rotation), 1.0, msg="quaternions are normalized")
        self.assertEqual(clip.binding(20, "m_FocalLength").curve_start, 7)
        dense_binding = clip.bindings[3]
        self.assertEqual(dense_binding.attribute_name, "")
        self.assertAlmostEqual(clip.evaluate(dense_binding, 0.25)[0], 15.0, msg="dense curves interpolate linearly")
        self.assertEqual(clip.evaluate(clip.binding(4, "localScale"), 0.0), [1.0, 1.0, 1.0])

    def test_pptr_curves_follow_float_curves_in_the_streamed_data(self):
        tree = clip_tree(
            streamed_frames=[
                (-3.4028234663852886e38, [(0, 0.0, 0.0, 0.0, 0.25), (1, 0.0, 0.0, 0.0, 0.0)]),
                (1.5, [(1, 0.0, 0.0, 0.0, 1.0)]),
                (3.0, [(1, 0.0, 0.0, 0.0, 2.0)]),
            ],
            streamed_count=1,
            bindings=[(0, crc32("m_Color.r"), 114), (0, crc32("m_Sprite"), 114)],
        )
        tree["m_ClipBindingConstant"]["genericBindings"][1]["isPPtrCurve"] = 1
        clip = Clip(tree)
        self.assertFalse(clip.curve_mismatch)
        self.assertAlmostEqual(clip.evaluate(clip.bindings[0], 2.0)[0], 0.25)
        self.assertTrue(clip.bindings[1].is_pptr)
        self.assertEqual(clip.pptr_keys(clip.bindings[1]), [(0.0, 0), (1.5, 1), (3.0, 2)])

    def test_script_field_names_resolve_by_crc32(self):
        tree = clip_tree([], 0, constants=(0.5,), bindings=[(0, crc32("offset"), 114)])
        clip = Clip(tree)
        clip.name_attributes(["target", "offset"])
        self.assertEqual(clip.bindings[0].attribute_name, "offset")


if __name__ == "__main__":
    unittest.main()
