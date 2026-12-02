"""Decode and evaluate Unity generic (non-humanoid) AnimationClips.

A compiled clip stores its curves in m_MuscleClip.m_Clip as three blocks, in this order:
  streamed  - cubic segments: frames of (time, [(curve, c0, c1, c2, c3)]),
              value(t) = ((c0*dt + c1)*dt + c2)*dt + c3 with dt = t - key time,
              valid until the next key of the same curve;
  dense     - samples at a fixed rate, frame-major, linearly interpolated;
  constant  - one value per curve.
The flat curve list (streamed, then dense, then constant) maps onto
m_ClipBindingConstant.genericBindings in order. A Transform binding takes 3 floats
(attribute 1 position, 3 scale, 4 euler) or 4 (attribute 2 rotation quaternion);
any other binding takes 1. Non-Transform attributes and child paths are CRC32 hashes.
"""

from __future__ import annotations

import bisect
import math
import struct
import zlib
from dataclasses import dataclass, field

TRANSFORM = 4
TYPE_NAMES = {1: "GameObject", 4: "Transform", 20: "Camera", 23: "MeshRenderer", 95: "Animator", 108: "Light",
              114: "MonoBehaviour", 137: "SkinnedMeshRenderer", 198: "ParticleSystem", 212: "SpriteRenderer"}
TRANSFORM_ATTRIBUTES = {1: ("localPosition", 3), 2: ("localRotation", 4), 3: ("localScale", 3), 4: ("localEulerAngles", 3)}

# Property names commonly animated on built-in components; matched by CRC32.
KNOWN_ATTRIBUTES = [
    "m_FocalLength", "field of view", "near clip plane", "far clip plane", "m_LensShift.x", "m_LensShift.y",
    "m_SensorSize.x", "m_SensorSize.y", "m_Enabled", "m_IsActive", "m_Intensity", "m_Range", "m_SpotAngle",
    "m_InnerSpotAngle", "m_Color.r", "m_Color.g", "m_Color.b", "m_Color.a", "m_BounceIntensity",
    "m_ColorTemperature",
]


def crc32(text: str) -> int:
    return zlib.crc32(text.encode("utf-8"))


@dataclass
class Binding:
    path: int
    attribute: int
    type_id: int
    custom_type: int
    script: dict | None
    curve_start: int
    curve_count: int
    is_pptr: bool = False
    attribute_name: str = ""

    @property
    def type_name(self) -> str:
        return TYPE_NAMES.get(self.type_id, str(self.type_id))


@dataclass
class Curve:
    """One float channel. kind: 'streamed' | 'dense' | 'constant'."""
    kind: str
    keys: list = field(default_factory=list)       # streamed: [(time, (c0, c1, c2, c3))] sorted by time
    times: list = field(default_factory=list)      # streamed: key times (for bisect)
    samples: list = field(default_factory=list)    # dense: values per frame
    begin: float = 0.0                             # dense
    rate: float = 30.0                             # dense
    value: float = 0.0                             # constant

    def evaluate(self, t: float) -> float:
        if self.kind == "constant":
            return self.value
        if self.kind == "dense":
            if not self.samples:
                return 0.0
            position = (t - self.begin) * self.rate
            if position <= 0:
                return self.samples[0]
            last = len(self.samples) - 1
            if position >= last:
                return self.samples[last]
            index = int(position)
            frac = position - index
            return self.samples[index] * (1 - frac) + self.samples[index + 1] * frac
        if not self.keys:
            return 0.0
        index = bisect.bisect_right(self.times, t) - 1
        if index < 0:
            index = 0
        key_time, (c0, c1, c2, c3) = self.keys[index]
        dt = t - key_time if math.isfinite(key_time) else 0.0
        if dt < 0:
            dt = 0.0
        return ((c0 * dt + c1) * dt + c2) * dt + c3


def words_to_bytes(words) -> bytes:
    return struct.pack(f"<{len(words)}I", *[int(w) & 0xFFFFFFFF for w in words])


def parse_streamed(words, curve_count: int) -> list[Curve]:
    """Split StreamedClip data into one Curve per curve index."""
    data = words_to_bytes(words)
    curves = [Curve("streamed") for _ in range(curve_count)]
    offset = 0
    size = len(data)
    while offset + 8 <= size:
        time, key_count = struct.unpack_from("<fi", data, offset)
        offset += 8
        for _ in range(key_count):
            if offset + 20 > size:
                raise ValueError("streamed clip data truncated")
            index, c0, c1, c2, c3 = struct.unpack_from("<iffff", data, offset)
            offset += 20
            if 0 <= index < curve_count:
                curves[index].keys.append((time, (c0, c1, c2, c3)))
    for curve in curves:
        curve.keys.sort(key=lambda key: key[0])
        curve.times = [key[0] for key in curve.keys]
    return curves


def parse_dense(dense: dict) -> list[Curve]:
    count = int(dense["m_CurveCount"])
    frames = int(dense["m_FrameCount"])
    samples = list(dense["m_SampleArray"])
    rate = float(dense["m_SampleRate"]) or 30.0
    begin = float(dense.get("m_BeginTime", 0.0))
    curves = []
    for c in range(count):
        curves.append(Curve("dense", samples=[float(samples[f * count + c]) for f in range(frames) if f * count + c < len(samples)],
                            begin=begin, rate=rate))
    return curves


def parse_constant(constant: dict) -> list[Curve]:
    return [Curve("constant", value=float(v)) for v in constant.get("data", [])]


class Clip:
    def __init__(self, tree: dict):
        self.name = tree.get("m_Name", "")
        muscle = tree["m_MuscleClip"]
        block = muscle["m_Clip"]
        block = block.get("data", block)
        streamed = block["m_StreamedClip"]
        self.start = float(muscle.get("m_StartTime", 0.0))
        self.stop = float(muscle.get("m_StopTime", 0.0))
        self.sample_rate = float(tree.get("m_SampleRate", 30.0))
        self.bindings: list[Binding] = []
        cursor = 0
        for raw in tree["m_ClipBindingConstant"]["genericBindings"]:
            type_id = int(raw["typeID"])
            attribute = int(raw["attribute"])
            count = TRANSFORM_ATTRIBUTES.get(attribute, ("", 1))[1] if type_id == TRANSFORM else 1
            binding = Binding(int(raw["path"]), attribute, type_id, int(raw.get("customType", 0)),
                              raw.get("script"), cursor, count, is_pptr=bool(raw.get("isPPtrCurve", 0)))
            if type_id == TRANSFORM and attribute in TRANSFORM_ATTRIBUTES:
                binding.attribute_name = TRANSFORM_ATTRIBUTES[attribute][0]
            else:
                binding.attribute_name = next((n for n in KNOWN_ATTRIBUTES if crc32(n) == attribute), "")
            self.bindings.append(binding)
            cursor += count
        # PPtr curves (sprite / material swaps) come after every float curve; their keys are in
        # the streamed data with indices past curveCount, valued as pptrCurveMapping indices.
        stream_count = int(streamed.get("curveCount", 0))
        stream = parse_streamed(streamed.get("data", []), max(stream_count, cursor))
        self.curves: list[Curve] = (
            stream[:stream_count] + parse_dense(block["m_DenseClip"]) + parse_constant(block["m_ConstantClip"])
        )
        self.curves += [stream[i] if i < len(stream) else Curve("streamed") for i in range(len(self.curves), cursor)]
        self.pptr_mapping = list(tree["m_ClipBindingConstant"].get("pptrCurveMapping", []))
        self.curve_mismatch = cursor != len(self.curves)

    def pptr_keys(self, binding: Binding) -> list[tuple[float, int]]:
        """(time, pptrCurveMapping index) steps of a PPtr binding; the first key covers t < its time too."""
        curve = self.curves[binding.curve_start] if binding.curve_start < len(self.curves) else None
        if curve is None or curve.kind != "streamed":
            return []
        out = []
        for time, (_, _, _, value) in curve.keys:
            index = int(round(value))
            if out and out[-1][1] == index:
                continue
            out.append((max(time, 0.0), index))  # the first key sits at -FLT_MAX
        return out

    def name_attributes(self, candidates: list[str]) -> None:
        """Fill unnamed attributes from candidate names (e.g. a script's field names)."""
        table = {crc32(n): n for n in candidates}
        for binding in self.bindings:
            if not binding.attribute_name and binding.attribute in table:
                binding.attribute_name = table[binding.attribute]

    def binding(self, type_id: int, attribute_name: str, path: int = 0) -> Binding | None:
        for binding in self.bindings:
            if binding.type_id == type_id and binding.attribute_name == attribute_name and binding.path == path:
                return binding
        return None

    def evaluate(self, binding: Binding, t: float) -> list[float]:
        values = [self.curves[binding.curve_start + i].evaluate(t)
                  for i in range(binding.curve_count) if binding.curve_start + i < len(self.curves)]
        if binding.type_id == TRANSFORM and binding.attribute == 2 and len(values) == 4:
            length = math.sqrt(sum(v * v for v in values)) or 1.0
            values = [v / length for v in values]
        return values

    def describe_bindings(self) -> list[dict]:
        return [{"path": b.path, "type": b.type_name, "attribute": b.attribute_name or b.attribute,
                 "curves": b.curve_count, "kinds": sorted({self.curves[b.curve_start + i].kind
                                                          for i in range(b.curve_count)
                                                          if b.curve_start + i < len(self.curves)})}
                for b in self.bindings]
