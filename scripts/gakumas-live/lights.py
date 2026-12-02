"""Real-time stage lights of a live (Unity Light components in the live prefab).

The game draws ~10-20 deferred spot / point lights per frame (F9 capture: _LightPosWS,
_LightColor = linear colour x intensity, _LightAttenuation = (1/range^2, ..., spot scale,
spot offset)). They come from two systems:

- equipment lights (EquipmentReceiver/*/reallight-*): LiveLightComponent.OnApply sets
  colour = stream rgba and intensity = intensityScale x stream intensity. The player
  evaluates them from equipment.json at run time, so they are only listed here;
- timeline lights (RealLight/*, Gobo/*): Light / Gobo director AnimationTracks. A base track
  holds colour clips or an infinite "Recorded" clip; override child tracks hold intensity
  clips (eff_light_int_N) and further Recorded clips (position, angle, range, colour). These
  are baked here at a fixed rate with Unity Timeline's mixing;
- CampusLightTracks (ttmr-001 and later): CampusLightMixerBehaviour.PrepareFrame sums every
  clip's colour, intensity, range, spot angle, inner ratio and anchor transform weighted by the
  clip weight (no normalising: with no clip the light is off), then CampusLightAnchor sets the
  Light (inner angle = spot x ratio) and, when controlTransform, CampusTransformAnchor places it:
  position = anchor + anchorOffset + distance x (AngleAxis(yaw, up) x AngleAxis(pitch, right) x
  back), facing the anchor (LateUpdate world axes; the one useCamera + controlTransform clip
  falls back to them). Anchors on VirtualActor_* follow the idol: those frames are stored
  relative to her head (channel `anchor` = 1) and the player adds the head position.

Lights whose rendering layers include the stage renderers' layer (1) or the actor layer (4)
are exported: the captured _LightLayerMask is the light's layers | 16, stage renderers are
layer 1, and CampusActorRenderPass.SetupActorLighting gives the idols only the visible lights
with m_RenderingLayers & 4 (up to 8; e.g. fktn-001: Spot Light_C / L / R and the Chara lights,
not Spot Light_S or the equipment lights). Each entry keeps its `layers` for the player.
"""

from __future__ import annotations

import math
import struct

from anim_clip import KNOWN_ATTRIBUTES, Clip
from equipment import Hierarchy, mat_mul, quat_matrix, to_gltf
from timeline import director_name, exposed_references, find_directors, track_bindings
from unity_assets import AssetSet

LIGHT_TYPES = {0: "spot", 1: "directional", 2: "point"}
STAGE_LAYER = 1
ACTOR_LAYER = 4
ANIMATION_TRACK = "UnityEngine.Timeline.AnimationTrack"
CHANNELS = 13  # position xyz, forward xyz (glTF), colour rgb (linear x intensity), range, spot, inner, anchor
CAMPUS_LIGHT_TRACK = "Campus.Timeline.CampusLightTrack"
LIGHT_FIELDS = {"m_Color.r": "r", "m_Color.g": "g", "m_Color.b": "b", "m_Intensity": "intensity",
                "m_Range": "range", "m_SpotAngle": "spot", "m_InnerSpotAngle": "inner"}


def linear(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def euler_quat(e):
    """Unity Quaternion.Euler (degrees): Z, then X, then Y."""
    x, y, z = (math.radians(v) / 2 for v in e)
    cx, sx, cy, sy, cz, sz = math.cos(x), math.sin(x), math.cos(y), math.sin(y), math.cos(z), math.sin(z)
    # q = qy * qx * qz
    return [cy * sx * cz + sy * cx * sz, sy * cx * cz - cy * sx * sz, cy * cx * sz - sy * sx * cz, cy * cx * cz + sy * sx * sz]


def quat_mul(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
            aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz]


def quat_rotate(q, v):
    x, y, z, w = q
    p = quat_mul(quat_mul(q, [v[0], v[1], v[2], 0.0]), [-x, -y, -z, w])
    return p[:3]


def quat_euler(q):
    """Inverse of euler_quat (degrees), for the rest pose of lights whose angles are animated."""
    x, y, z, w = q
    sx = max(-1.0, min(1.0, 2 * (w * x - y * z)))
    ax = math.asin(sx)
    ay = math.atan2(2 * (w * y + x * z), 1 - 2 * (x * x + y * y))
    az = math.atan2(2 * (w * z + x * y), 1 - 2 * (x * x + z * z))
    return [math.degrees(ax), math.degrees(ay), math.degrees(az)]


def hermite(keys, x):
    """Two-or-more-key AnimationCurve [(t, v, in, out)] (Unity mix curves)."""
    if x <= keys[0][0]:
        return keys[0][1]
    for k0, k1 in zip(keys, keys[1:]):
        if x <= k1[0]:
            dt = k1[0] - k0[0]
            if dt <= 0:
                return k1[1]
            t = (x - k0[0]) / dt
            t2, t3 = t * t, t * t * t
            return ((2 * t3 - 3 * t2 + 1) * k0[1] + (t3 - 2 * t2 + t) * dt * k0[3]
                    + (-2 * t3 + 3 * t2) * k1[1] + (t3 - t2) * dt * k1[2])
    return keys[-1][1]


def _mix_keys(curve):
    keys = (curve or {}).get("m_Curve") or []
    if len(keys) < 2:
        return None
    return [(k["time"], k["value"], k["inSlope"] if math.isfinite(k["inSlope"]) else 0.0,
             k["outSlope"] if math.isfinite(k["outSlope"]) else 0.0) for k in keys]


def _num(value, default=0.0):
    if value == "inf" or (isinstance(value, float) and math.isinf(value)):
        return math.inf
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


class TimelineClipRow:
    """One TimelineClip of an AnimationTrack with its decoded AnimationClip."""

    def __init__(self, assets: AssetSet, track, row):
        self.start = _num(row.get("m_Start"))
        self.duration = _num(row.get("m_Duration"))
        self.end = self.start + self.duration
        self.clip_in = _num(row.get("m_ClipIn"))
        self.time_scale = _num(row.get("m_TimeScale"), 1.0) or 1.0
        self.blend_in = max(_num(row.get("m_BlendInDuration"), -1), _num(row.get("m_EaseInDuration")), 0.0)
        self.blend_out = max(_num(row.get("m_BlendOutDuration"), -1), _num(row.get("m_EaseOutDuration")), 0.0)
        self.mix_in = _mix_keys(row.get("m_MixInCurve"))
        self.mix_out = _mix_keys(row.get("m_MixOutCurve"))
        self.pre_mode = int(row.get("m_PreExtrapolationMode", 0))
        self.post_mode = int(row.get("m_PostExtrapolationMode", 0))
        self.pre_time = _num(row.get("m_PreExtrapolationTime"))
        self.post_time = _num(row.get("m_PostExtrapolationTime"))
        playable = assets.resolve(row.get("m_Asset"), track)
        animation = assets.resolve(assets.tree(playable).get("m_Clip"), playable) if playable is not None else None
        self.clip = _clip(assets, animation)

    def sample(self, t):
        """(local time, weight) at timeline time t, or None when the clip does not contribute."""
        if self.start <= t < self.end:
            weight = 1.0
            if self.blend_in > 0 and t < self.start + self.blend_in:
                u = (t - self.start) / self.blend_in
                weight *= hermite(self.mix_in, u) if self.mix_in else u * u * (3 - 2 * u)
            if self.blend_out > 0 and t > self.end - self.blend_out:
                u = (t - (self.end - self.blend_out)) / self.blend_out
                weight *= hermite(self.mix_out, u) if self.mix_out else 1 - u * u * (3 - 2 * u)
            return self.clip_in + (t - self.start) * self.time_scale, weight
        # Extrapolation (Hold / Loop / ... of 1 s constant clips all hold the edge value).
        if t < self.start and self.pre_mode and t >= self.start - self.pre_time:
            return self.clip_in, 1.0
        if t >= self.end and self.post_mode and t < self.end + self.post_time:
            return self.clip_in + self.duration * self.time_scale, 1.0
        return None


def _clip(assets, animation):
    if animation is None or animation.type.name != "AnimationClip":
        return None
    clip = Clip(assets.tree(animation))
    clip.name_attributes(KNOWN_ATTRIBUTES)
    clip.length = float(assets.tree(animation).get("m_MuscleClip", {}).get("m_StopTime", 0.0) or 0.0)
    return clip


def clip_values(clip, t) -> dict:
    """Animated light properties and local transform of the bound object at clip time t."""
    out = {}
    if clip is None:
        return out
    t = min(max(t, 0.0), clip.length) if clip.length > 0 else max(t, 0.0)
    for name, key in LIGHT_FIELDS.items():
        binding = clip.binding(108, name)
        if binding is not None:
            out[key] = clip.evaluate(binding, t)[0]
    for name, key in (("localPosition", "position"), ("localEulerAngles", "euler")):
        binding = clip.binding(4, name)
        if binding is not None:
            out[key] = clip.evaluate(binding, t)
    return out


class Layer:
    """A base or override AnimationTrack (clips, or one infinite clip)."""

    def __init__(self, assets: AssetSet, track):
        tree = assets.tree(track)
        self.name = assets.name(track)
        self.muted = bool(tree.get("m_Muted", 0))
        self.rows = [TimelineClipRow(assets, track, row) for row in tree.get("m_Clips", [])]
        self.infinite = _clip(assets, assets.resolve(tree.get("m_InfiniteClip"), track)) if not self.rows else None
        # Recorded (infinite) clips animate the bound root as root motion: Timeline places
        # them with the track's infinite-clip offset (position + rotation).
        position = tree.get("m_InfiniteClipOffsetPosition") or {}
        euler = tree.get("m_InfiniteClipOffsetEulerAngles") or {}
        self.offset_position = [float(position.get(k, 0)) for k in "xyz"]
        self.offset_rotation = euler_quat([float(euler.get(k, 0)) for k in "xyz"])
        self.time_offset = float(tree.get("m_InfiniteClipTimeOffset", 0) or 0)

    def apply(self, t, state):
        if self.muted:
            return
        if self.infinite is not None:
            values = clip_values(self.infinite, t + self.time_offset)
            if "position" in values:
                rotated = quat_rotate(self.offset_rotation, values["position"])
                values["position"] = [rotated[i] + self.offset_position[i] for i in range(3)]
            if "euler" in values:
                values["euler"] = quat_euler(quat_mul(self.offset_rotation, euler_quat(values["euler"])))
            state.update(values)
            return
        sums, weights = {}, {}
        for row in self.rows:
            sampled = row.sample(t)
            if sampled is None or sampled[1] <= 0:
                continue
            local, weight = sampled
            for key, value in clip_values(row.clip, local).items():
                if isinstance(value, list):
                    acc = sums.setdefault(key, [0.0] * len(value))
                    for i, v in enumerate(value):
                        acc[i] += v * weight
                else:
                    sums[key] = sums.get(key, 0.0) + value * weight
                weights[key] = weights.get(key, 0.0) + weight
        # Weights below 1 blend over what the layers below (or the defaults) give.
        for key, total in sums.items():
            w = weights[key]
            rest = max(0.0, 1.0 - w)
            below = state[key]
            if isinstance(total, list):
                state[key] = [total[i] + rest * below[i] for i in range(len(total))]
            else:
                state[key] = total + rest * below


class CampusLightLayer:
    """One CampusLightTrack: CampusLightAsset clips mixed by CampusLightMixerBehaviour."""

    FIELDS = ("intensity", "range", "spotAngle", "innerSpotAngleRatio", "yaw", "pitch", "roll", "distance")

    def __init__(self, assets: AssetSet, track, references: dict):
        tree = assets.tree(track)
        self.name = assets.name(track)
        self.muted = bool(tree.get("m_Muted", 0))
        self.clips = []
        for row in tree.get("m_Clips", []):
            playable = assets.resolve(row.get("m_Asset"), track)
            behaviour = (assets.tree(playable) or {}).get("behaviour") if playable is not None else None
            if not behaviour:
                continue
            exposed = (behaviour.get("_anchorReference") or {}).get("exposedName")
            try:
                anchor = references.get(int(exposed)) if exposed not in (None, "") else None
            except (TypeError, ValueError):
                anchor = None
            if anchor is not None and anchor.type.name != "GameObject":
                anchor = assets.game_object(anchor)
            color = behaviour.get("color") or {}
            offset = behaviour.get("anchorOffset") or {}
            self.clips.append({
                "row": TimelineClipRow(assets, track, row),
                "values": {key: float(behaviour.get(key, 0.0) or 0.0) for key in self.FIELDS},
                "color": [float(color.get(c, 0.0)) for c in "rgb"],
                "offset": [float(offset.get(k, 0.0)) for k in "xyz"],
                "control": bool(behaviour.get("controlTransform", 0)),
                "anchor": assets.path(anchor) if anchor is not None else None,
            })

    def sample(self, t):
        """Mixed light values at t, or None when the track is muted."""
        if self.muted:
            return None
        out = {key: 0.0 for key in self.FIELDS}
        out.update(color=[0.0, 0.0, 0.0], offset=[0.0, 0.0, 0.0], control=False, anchor=None)
        for clip in self.clips:
            sampled = clip["row"].sample(t)
            if sampled is None:
                continue
            weight = sampled[1]
            if weight == 0:
                continue
            for key, value in clip["values"].items():
                out[key] += value * weight
            for i in range(3):
                out["color"][i] += clip["color"][i] * weight
                out["offset"][i] += clip["offset"][i] * weight
            if weight > 0:
                out["control"] = clip["control"]
                out["anchor"] = clip["anchor"]
        return out


def _anchor_direction(yaw: float, pitch: float):
    """CampusTransformAnchor.UpdateTransform with world axes: rotate Vector3.back by
    AngleAxis(yaw, up) x AngleAxis(pitch, right) (Unity coordinates)."""
    q = quat_mul(_axis_quat([0.0, 1.0, 0.0], yaw), _axis_quat([1.0, 0.0, 0.0], pitch))
    return quat_rotate(q, [0.0, 0.0, -1.0])


def _axis_quat(axis, degrees):
    half = math.radians(degrees) / 2
    s = math.sin(half)
    return [axis[0] * s, axis[1] * s, axis[2] * s, math.cos(half)]


def _active_in_hierarchy(assets: AssetSet, game_object) -> bool:
    transform = assets.transform(game_object)
    while transform is not None:
        node = assets.resolve(assets.tree(transform).get("m_GameObject"), transform)
        if node is not None and not assets.tree(node).get("m_IsActive", 1):
            return False
        transform = assets.resolve(assets.tree(transform).get("m_Father"), transform)
    return True


def _light_layers(assets: AssetSet, game_object, tree) -> int:
    """URP light layers: UniversalAdditionalLightData.m_RenderingLayers (Light.m_RenderingLayerMask
    is not what the deferred pass tests; e.g. Point Light_Chara_01 has 5 there but 4 here)."""
    for component in assets.components(game_object):
        if component.type.name == "MonoBehaviour" and assets.script_name(component).endswith("UniversalAdditionalLightData"):
            data = assets.tree(component)
            return int(data.get("m_RenderingLayers", data.get("m_LightLayerMask", 1)))
    return int(tree.get("m_RenderingLayerMask", 1))


# PositionConstraint sources that follow the idol; the player adds their position per frame
# (lights.bin channel `anchor`: 1 = head, 2 = hips on the floor plane).
FOLLOW_SOURCES = {"VirtualActor_00/Head": 1.0, "VirtualActor_00/Hips-PosXZ": 2.0}


def _follow_constraint(assets: AssetSet, hierarchy: Hierarchy, game_object):
    """The light's own or nearest ancestor PositionConstraint on the idol (hski-001 Spot Light_S_02
    follows VirtualActor_00/Hips-PosXZ). Unity: world position = source + m_TranslationOffset on the
    affected axes, m_TranslationAtRest on the others (weight 1). The F9 capture of hski-001 puts
    Spot Light_S_02 at hips XZ (y 0) + offset (-0.096, 6.09, 5.95)."""
    transform = assets.transform(game_object)
    while transform is not None:
        node = assets.resolve(assets.tree(transform).get("m_GameObject"), transform)
        for component in assets.components(node) if node is not None else []:
            if component.type.name != "PositionConstraint":
                continue
            tree = assets.tree(component)
            if not tree.get("m_Enabled", 1) or not tree.get("m_Active", True) or float(tree.get("m_Weight", 1)) <= 0:
                continue
            sources = [(assets.resolve(row.get("sourceTransform"), component), float(row.get("weight", 0)))
                       for row in tree.get("m_Sources", [])]
            sources = [(assets.path(target), weight) for target, weight in sources if target is not None and weight > 0]
            if len(sources) != 1 or sources[0][0] not in FOLLOW_SOURCES:
                continue
            world = hierarchy.world(transform)
            offset = tree.get("m_TranslationOffset") or {}
            rest = tree.get("m_TranslationAtRest") or {}
            axes = [bool(tree.get(f"m_AffectTranslation{axis}", True)) for axis in "XYZ"]
            return {"source": sources[0][0], "anchor": FOLLOW_SOURCES[sources[0][0]],
                    "rest": [world[0][3], world[1][3], world[2][3]],
                    "offset": [float(offset.get(k, 0.0)) for k in "xyz"],
                    "atRest": [float(rest.get(k, 0.0)) for k in "xyz"], "axes": axes}
        transform = hierarchy.parent(transform)
    return None


def _follow_sample(sample, follow):
    """Move a baked sample (glTF) from the constrained object's rest position to source + offset,
    with the source at the origin; the player adds the idol's head / hips (XZ) position."""
    out = list(sample)
    for i in range(3):
        target = follow["offset"][i] if follow["axes"][i] else follow["atRest"][i]
        delta = target - follow["rest"][i]
        out[i] += -delta if i == 0 else delta  # glTF: X mirrored
    out[12] = follow["anchor"]
    return out


def _look_at(assets: AssetSet, game_object):
    """An active LookAtConstraint overrides the light's rotation every frame (L / R / C aim at
    VirtualActor_00/Head, which follows the idol). Returned as {source, weight}."""
    for component in assets.components(game_object):
        if component.type.name != "LookAtConstraint":
            continue
        tree = assets.tree(component)
        if not tree.get("m_Enabled", 1) or not tree.get("m_Active", True) or float(tree.get("m_Weight", 1)) <= 0:
            return None
        for source in tree.get("m_Sources", []):
            target = assets.resolve(source.get("sourceTransform"), component)
            if target is not None and float(source.get("weight", 0)) > 0:
                return {"source": assets.path(target), "weight": float(tree.get("m_Weight", 1)),
                        "roll": float(tree.get("m_Roll", 0))}
    return None


def build_lights(assets: AssetSet, bundle: str, duration: float, equipment: dict | None, fps: int = 30):
    """Returns (lights.json dict, baked float32 bytes, report)."""
    hierarchy = Hierarchy(assets)
    equipment_paths = {}
    for index, fixture in enumerate((equipment or {}).get("fixtures", [])):
        light = fixture.get("light")
        if light and light.get("path"):
            equipment_paths[light["path"]] = index

    # Every Light component.
    lights = {}
    for obj in assets.objects(bundle):
        if obj.type.name != "Light":
            continue
        tree = assets.tree(obj)
        game_object = assets.game_object(obj)
        transform = hierarchy.transform_of(obj)
        position, rotation, scale = hierarchy.local(transform)
        color = tree.get("m_Color") or {}
        lights[(id(game_object.assets_file), game_object.path_id)] = {
            "path": assets.path(obj),
            "type": LIGHT_TYPES.get(int(tree.get("m_Type", 2)), "point"),
            "layers": _light_layers(assets, game_object, tree),
            "enabled": bool(tree.get("m_Enabled", 1)) and _active_in_hierarchy(assets, game_object),
            "defaults": {"r": float(color.get("r", 1)), "g": float(color.get("g", 1)), "b": float(color.get("b", 1)),
                         "intensity": float(tree.get("m_Intensity", 1)), "range": float(tree.get("m_Range", 10)),
                         "spot": float(tree.get("m_SpotAngle", 30)), "inner": float(tree.get("m_InnerSpotAngle", 21.8)),
                         "position": position, "euler": quat_euler(rotation)},
            "rotation": rotation, "scale": scale,
            "parentWorld": hierarchy.world(hierarchy.parent(transform)),
            "layers_stack": [],
            "campus": [],
            "lookAt": _look_at(assets, game_object),
            "follow": _follow_constraint(assets, hierarchy, game_object),
        }

    # Light / Gobo director tracks bound to a light's GameObject (and every other object their
    # AnimationTracks move, for CampusLight anchors such as RealLight/SL_Controller).
    animated_objects = {}
    for director in find_directors(assets, bundle):
        if director_name(assets, director) not in ("Light", "Gobo"):
            continue
        timeline = assets.resolve(assets.tree(director).get("m_PlayableAsset"), director)
        if timeline is None:
            continue
        bindings = track_bindings(assets, director)
        references = exposed_references(assets, director)

        def visit(track, bound_light):
            tree = assets.tree(track)
            target = bindings.get((id(track.assets_file), track.path_id))
            if target is not None:
                game_object = assets.game_object(target) if target.type.name != "GameObject" else target
                bound_light = lights.get((id(game_object.assets_file), game_object.path_id)) if game_object is not None else None
                if game_object is not None and assets.script_name(track) == ANIMATION_TRACK:
                    animated_objects.setdefault(assets.path(game_object), (game_object, []))[1].append(Layer(assets, track))
            script = assets.script_name(track)
            if bound_light is not None and script == ANIMATION_TRACK:
                bound_light["layers_stack"].append(Layer(assets, track))
            if bound_light is not None and script == CAMPUS_LIGHT_TRACK:
                bound_light["campus"].append(CampusLightLayer(assets, track, references))
            for pointer in tree.get("m_Children", []):
                child = assets.resolve(pointer, track)
                if child is not None:
                    # Override tracks inherit the parent's binding; group tracks do not bind.
                    visit(child, bound_light)

        for pointer in assets.tree(timeline).get("m_Tracks", []):
            track = assets.resolve(pointer, timeline)
            if track is not None:
                visit(track, None)

    frame_count = int(math.floor(duration * fps)) + 1
    anchors = AnchorTracker(assets, hierarchy, animated_objects)
    baked_lights, samples, report_lights = [], [], []
    equipment_lights = []
    for light in sorted(lights.values(), key=lambda item: item["path"]):
        exported = bool(light["layers"] & (STAGE_LAYER | ACTOR_LAYER))
        if light["path"] in equipment_paths:
            if exported and light["enabled"]:
                equipment_lights.append({"path": light["path"], "fixture": equipment_paths[light["path"]], "layers": light["layers"]})
            continue
        if not exported or not light["enabled"] or light["type"] == "directional":
            continue
        stack = light["layers_stack"]
        campus = light["campus"]
        if not stack and not campus and light["defaults"]["intensity"] <= 0:
            continue
        frames = []
        peak = 0.0
        for frame in range(frame_count):
            t = frame / fps
            state = {key: (list(value) if isinstance(value, list) else value) for key, value in light["defaults"].items()}
            for layer in stack:
                layer.apply(t, state)
            sample = _world_sample(light, state)
            if light["follow"]:
                sample = _follow_sample(sample, light["follow"])
            for layer in campus:
                mixed = layer.sample(t)
                if mixed is not None:
                    sample = _campus_sample(sample, mixed, anchors, t)
            frames.append(sample)
            peak = max(peak, max(sample[6:9]))
        if peak <= 0:
            continue
        entry = {"path": light["path"], "type": light["type"], "layers": light["layers"],
                 "tracks": [layer.name for layer in stack] + [layer.name for layer in campus]}
        if light["lookAt"]:
            entry["lookAt"] = light["lookAt"]
        if light["follow"]:
            entry["follow"] = light["follow"]["source"]
        baked_lights.append(entry)
        samples.append(frames)
        report_lights.append({"path": light["path"], "peak": round(peak, 3), "tracks": len(stack)})

    # Frame-major float32: [frame][light][channel].
    blob = bytearray()
    for frame in range(frame_count):
        for light_frames in samples:
            blob += struct.pack(f"<{CHANNELS}f", *light_frames[frame])
    data = {
        "format": "gakumas-live-lights/1",
        "fps": fps,
        "frames": frame_count,
        "channels": ["px", "py", "pz", "fx", "fy", "fz", "r", "g", "b", "range", "spot", "inner", "anchor"],
        "file": "lights.bin",
        "timeline": baked_lights,
        "equipment": equipment_lights,
    }
    report = {"timeline": len(baked_lights), "equipment": len(equipment_lights), "frames": frame_count,
              "bytes": len(blob), "lights": report_lights}
    return data, bytes(blob), report


def _world_sample(light, state):
    rotation = euler_quat(state["euler"])
    local = quat_matrix(rotation, state["position"], light["scale"])
    world = mat_mul(light["parentWorld"], local)
    position = [world[0][3], world[1][3], world[2][3]]
    forward = [world[0][2], world[1][2], world[2][2]]
    length = math.sqrt(sum(v * v for v in forward)) or 1.0
    intensity = max(0.0, state["intensity"])
    color = [linear(max(0.0, state[c])) * intensity for c in "rgb"]
    # glTF: X mirrored.
    return [-position[0], position[1], position[2], -forward[0] / length, forward[1] / length, forward[2] / length,
            *color, state["range"], state["spot"], state["inner"], 0.0]


class AnchorTracker:
    """World positions (Unity) of CampusLight anchors: static objects from the hierarchy, objects
    moved by Light-director AnimationTracks evaluated like lights. VirtualActor_* follow the idol
    and are resolved by the player (returns None)."""

    def __init__(self, assets: AssetSet, hierarchy: Hierarchy, animated: dict):
        self.assets = assets
        self.hierarchy = hierarchy
        self.animated = animated
        self.objects = {}
        self.by_path = None

    def position(self, path: str, t: float):
        if path.startswith("VirtualActor"):
            return None
        entry = self.objects.get(path)
        if entry is None:
            game_object, layers = self.animated.get(path, (None, []))
            if game_object is None:
                if self.by_path is None:
                    self.by_path = {self.assets.path(obj): obj for obj in self.assets.objects() if obj.type.name == "GameObject"}
                game_object = self.by_path.get(path)
            transform = self.assets.transform(game_object) if game_object is not None else None
            if transform is None:
                self.objects[path] = entry = {"static": [0.0, 0.0, 0.0]}
            else:
                position, rotation, scale = self.hierarchy.local(transform)
                entry = {"layers": layers, "rest": {"position": position, "euler": quat_euler(rotation), "scale": scale,
                                                    "intensity": 0.0, "range": 0.0, "spot": 0.0, "inner": 0.0,
                                                    "r": 0.0, "g": 0.0, "b": 0.0},
                         "parent": self.hierarchy.world(self.hierarchy.parent(transform))}
                if not layers:
                    world = self.hierarchy.world(transform)
                    entry = {"static": [world[0][3], world[1][3], world[2][3]]}
                self.objects[path] = entry
        if "static" in entry:
            return entry["static"]
        state = {key: (list(value) if isinstance(value, list) else value) for key, value in entry["rest"].items()}
        for layer in entry["layers"]:
            layer.apply(t, state)
        local = quat_matrix(euler_quat(state["euler"]), state["position"], entry["rest"]["scale"])
        world = mat_mul(entry["parent"], local)
        return [world[0][3], world[1][3], world[2][3]]


def _campus_sample(sample, mixed, anchors: AnchorTracker, t: float):
    """Overwrite a baked sample with a CampusLightTrack's mixed values (Unity -> glTF on output)."""
    out = list(sample)
    intensity = max(0.0, mixed["intensity"])
    out[6:9] = [linear(max(0.0, c)) * intensity for c in mixed["color"]]
    out[9] = mixed["range"]
    out[10] = mixed["spotAngle"]
    out[11] = mixed["spotAngle"] * mixed["innerSpotAngleRatio"]
    if mixed["control"]:
        # The CampusTransformAnchor places the light: no constraint anchor carries over.
        out[12] = 0.0
        direction = _anchor_direction(mixed["yaw"], mixed["pitch"])
        relative = [mixed["offset"][i] + direction[i] * mixed["distance"] for i in range(3)]
        forward = [-v for v in direction]
        length = math.sqrt(sum(v * v for v in forward)) or 1.0
        forward = [v / length for v in forward]
        anchor = anchors.position(mixed["anchor"], t) if mixed["anchor"] else [0.0, 0.0, 0.0]
        if mixed["anchor"] and anchor is None:
            position, out[12] = relative, 1.0  # relative to the idol's head
        else:
            # Without an anchor object the game uses Vector3.zero and drops the offset.
            position = [anchor[i] + relative[i] for i in range(3)] if mixed["anchor"] else \
                [direction[i] * mixed["distance"] for i in range(3)]
        out[0:6] = [-position[0], position[1], position[2], -forward[0], forward[1], forward[2]]
    return out


__all__ = ["build_lights", "to_gltf"]
