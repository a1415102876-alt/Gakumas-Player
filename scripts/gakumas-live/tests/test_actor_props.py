import sys
import unittest
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from actor_props import _pick_euler_fn, _target_uses_xyz, gltf_rotation  # noqa: E402


class GripRotationTest(unittest.TestCase):
    def test_constant_speaker_grip_uses_fbx_order_before_mirroring_x(self):
        # RightHand1_I localEulerAnglesRaw, not a world-space correction.
        angles = [-73.335, -0.181, -100.365]
        clip = SimpleNamespace(length=1, evaluate=lambda binding, time: angles)
        decode = _pick_euler_fn(clip, object(), 60, 60,
                                default_xyz=_target_uses_xyz("Prop_Atbmspeaker", "RightHand1_I"))
        q = gltf_rotation(decode(angles))
        for actual, expected in zip(q, [-0.383367, -0.457867, 0.616698, 0.512904]):
            self.assertAlmostEqual(actual, expected, places=5)

    def test_order_override_is_specific_to_the_speaker_and_right_hand(self):
        self.assertFalse(_target_uses_xyz("Prop_Microphonestand", "RightHand1_I"))
        self.assertFalse(_target_uses_xyz("Prop_Atbmspeaker", "LeftHand1_I"))
        self.assertFalse(_target_uses_xyz("Prop_Atbmspeaker", None))
        self.assertTrue(_target_uses_xyz("Prop_Hknesuitcase", "Reference1_I"))


if __name__ == "__main__":
    unittest.main()
