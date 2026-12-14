"""Export authored Live face morphs using the actor face model's slot order."""
import math
from pathlib import Path
from anim_clip import Clip, crc32
from actors import collect_actor_tracks, _clip_from_define
from unity_assets import AssetSet


def sample_face_curves(source_assets: AssetSet, source, face_model: Path) -> tuple[float, dict]:
    """Map one face AnimationClip onto the named blendshapes of a face model."""
    model = AssetSet([face_model])
    component = next(o for o in model.objects() if model.script_name(o).endswith(".VLActorFaceModel"))
    shapes = model.tree(component)["blendShapes"]
    slots = {crc32(f"blendShapeWeights.w{i // 16}.w{i % 16}"): shape["blendShapeName"]
             for i, shape in enumerate(shapes)}
    clip = Clip(source_assets.tree(source))
    if clip.curve_mismatch:
        raise ValueError(f"{clip.name}: inconsistent facial curve count")
    fps = clip.sample_rate
    frames = math.ceil(clip.stop * fps) + 1
    curves = {}
    for binding in clip.bindings:
        if binding.path != crc32("Root_Face") or binding.attribute not in slots:
            continue
        values = [round(clip.evaluate(binding, i / fps)[0] / 100, 5) for i in range(frames)]
        curves[slots[binding.attribute]] = values[:1] if min(values) == max(values) else values
    return fps, curves


def build_faces(assets, bundle, models, fallback_idol=""):
    result = {}
    for track in collect_actor_tracks(assets, bundle):
        source = _clip_from_define(assets, track["define"], "faceAnimation")
        if source is None or not track.get("define_name"):
            continue
        # Common choreography (mot_live_chr_cmmn_*) has no idol in the define name.
        # Fall back to the singer named by the timeline's music clip.
        idol = track["define_name"].split("_")[3]
        path = models / f"mdl_chr_{idol}-base-0000_face"
        if not path.is_file() and fallback_idol:
            path = models / f"mdl_chr_{fallback_idol}-base-0000_face"
        if not path.is_file():
            continue
        fps, curves = sample_face_curves(assets, source, path)
        if curves:
            result[track["track"]] = dict(fps=fps, start=track["start"], duration=track["duration"],
                                          clipIn=track["clip_in"], speed=track["speed"], curves=curves)
    return result
