"""Export the Other director's Deco colour and intensity animation for sign emission."""

from __future__ import annotations

from anim_clip import Clip
from equipment import Hierarchy, to_gltf

COLOR_FIELDS = ("color.r", "color.g", "color.b")
INTENSITY_FIELDS = ("intensityInside", "intensityOutside")


def _animation(assets, track, clip_row):
    playable = assets.resolve(clip_row.get("m_Asset"), track)
    if playable is None:
        return None
    animation = assets.resolve(assets.tree(playable).get("m_Clip"), playable)
    return Clip(assets.tree(animation)) if animation is not None and animation.type.name == "AnimationClip" else None


def _value(clip, names, time, default):
    if clip is None:
        return default
    for name in names:
        binding = clip.binding(114, name)
        if binding is not None:
            return clip.evaluate(binding, time)[0]
    return default


def _active_clip(assets, track, time):
    active = [row for row in assets.tree(track).get("m_Clips", [])
              if float(row.get("m_Start", 0)) <= time < float(row.get("m_Start", 0)) + float(row.get("m_Duration", 0))]
    if not active:
        return None, 0.0
    row = max(active, key=lambda item: float(item.get("m_Start", 0)))
    playable = assets.resolve(row.get("m_Asset"), track)
    animation = assets.resolve(assets.tree(playable).get("m_Clip"), playable) if playable is not None else None
    if animation is None or animation.type.name != "AnimationClip":
        return None, 0.0
    clip = Clip(assets.tree(animation))
    clip_time = float(row.get("m_ClipIn", 0)) + (time - float(row.get("m_Start", 0))) * float(row.get("m_TimeScale", 1) or 1)
    return clip, clip_time


def export_deco(assets, bundle: str, duration: float, fps: int = 60) -> tuple[dict, dict]:
    """Bake the five Deco VLB colour/intensity tracks to a small, seekable sample array."""
    directors = [obj for obj in assets.objects(bundle) if obj.type.name == "PlayableDirector"
                 and assets.name(assets.game_object(obj)) == "Other"]
    hierarchy = Hierarchy(assets)
    targets = []
    issues = []
    for director in directors:
        timeline = assets.resolve(assets.tree(director).get("m_PlayableAsset"), director)
        if timeline is None:
            continue
        tree = assets.tree(timeline)
        bindings = {}
        for row in assets.tree(director).get("m_SceneBindings", []):
            track = assets.resolve(row.get("key"), director)
            target = assets.resolve(row.get("value"), director)
            if track is not None and target is not None:
                bindings[(id(track.assets_file), track.path_id)] = target

        def visit(track):
            if assets.name(track).startswith("Animation Track"):
                bound = bindings.get((id(track.assets_file), track.path_id))
                path = assets.path(bound) if bound is not None else ""
                if "/Deco_" in path:
                    children = assets.tree(track).get("m_Children", [])
                    child_tracks = [assets.resolve(pointer, track) for pointer in children]
                    intensity_track = next((child for child in child_tracks if child is not None and assets.name(child) == "int"), None)
                    game_object = assets.game_object(bound)
                    beam = assets.component(game_object, script="VLB.VolumetricLightBeamSD") if game_object is not None else None
                    if beam is None:
                        issues.append(f"{path}: missing VLB.VolumetricLightBeamSD")
                        return
                    beam_data = assets.tree(beam)
                    transform = hierarchy.transform_of(game_object)
                    beam_info = {
                        "world": to_gltf(hierarchy.world(transform)),
                        "spotAngle": float(beam_data.get("spotAngle", 25.0)),
                        "coneRadiusStart": float(beam_data.get("coneRadiusStart", 0.01)),
                        "fallOffEnd": float(beam_data.get("fallOffEnd", 15.0)),
                        "fresnelPow": float(beam_data.get("fresnelPow", 1.5)),
                        "attenuationEquation": int(beam_data.get("attenuationEquation", 1)),
                        "intensityInside": float(beam_data.get("intensityInside", 0.0)),
                        "intensityOutside": float(beam_data.get("intensityOutside", 0.0)),
                        "color": [float(beam_data.get("color", {}).get(channel, 1.0)) for channel in ("r", "g", "b")],
                        # VLB 3D noise and soft intersections; the player's beam shader uses both.
                        "noiseIntensity": float(beam_data.get("noiseIntensity", 0.0)) if beam_data.get("noiseMode", 0) else 0.0,
                        "depthBlendDistance": float(beam_data.get("depthBlendDistance", 2.0)),
                        "cameraClippingDistance": float(beam_data.get("cameraClippingDistance", 0.5)),
                    }
                    if not assets.tree(track).get("m_Clips"):
                        issues.append(f"{path}: missing colour clips")
                    targets.append((path, track, intensity_track, beam_info))
            for pointer in assets.tree(track).get("m_Children", []):
                child = assets.resolve(pointer, track)
                if child is not None:
                    visit(child)

        for pointer in tree.get("m_Tracks", []):
            track = assets.resolve(pointer, timeline)
            if track is not None and assets.name(track) == "Deco":
                visit(track)

    targets = list({path: (path, track, intensity, beam) for path, track, intensity, beam in targets}.values())
    if not targets:
        return {"format": "gakumas-deco/1", "fps": fps, "samples": []}, {"tracks": 0, "issues": ["Other/Deco tracks not found"]}

    frame_count = int(round(duration * fps)) + 1
    output = []
    for path, color_track, intensity_track, beam_info in targets:
        baked = []
        for frame in range(frame_count):
            time = frame / fps
            color_clip, color_time = _active_clip(assets, color_track, time)
            if color_clip is None:
                color = beam_info["color"]
            else:
                color_clip.name_attributes(COLOR_FIELDS)
                color = [_value(color_clip, (field,), color_time, beam_info["color"][index])
                         for index, field in enumerate(COLOR_FIELDS)]
            intensity_clip, intensity_time = _active_clip(assets, intensity_track, time) if intensity_track else (None, 0.0)
            if intensity_clip is None:
                intensity = max(beam_info["intensityInside"], beam_info["intensityOutside"])
            else:
                intensity_clip.name_attributes(INTENSITY_FIELDS)
                intensity = _value(intensity_clip, ("intensityOutside", "intensityInside"), intensity_time,
                                   beam_info["intensityOutside"])
            baked.append([*color, max(0.0, intensity)])
        output.append({"path": path, "beam": beam_info, "samples": baked})
    return {"format": "gakumas-deco/1", "fps": fps, "frameCount": frame_count, "tracks": output}, {
        "tracks": len(output), "frames": frame_count, "issues": issues,
    }
