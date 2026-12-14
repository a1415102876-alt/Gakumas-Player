"""Effect director: particle effects started by ControlTracks (ribbons, confetti, fireworks, dust).

Each ControlTrack clip activates a prefab object under `ParticleSystem/` and simulates every
ParticleSystem in its hierarchy at the clip's local time (ControlPlayableAsset with
updateParticle; postPlayback Revert hides it again after the clip). The live bundle keeps
Shuriken's serialized modules, so they are exported as data and simulated by
gakumas-live-effects.js:

- every system: world transform (Unity space), main settings, the enabled modules with
  MinMaxCurves as key lists ({m, s, n, max, min}) and MinMaxGradients as colour / alpha keys;
- renderer: render mode, particle and trail materials, stretch and size limits;
- materials: the shared effect shader's _BaseMap (PNG), _Color (HDR tint), blend factors;
- clips: start, duration, random seed and the systems they drive.

Effects attached to the idol (sweat, bound to face bones) are skipped.
"""

from __future__ import annotations

import math
from pathlib import Path

from timeline import director_name, exposed_references, find_directors
from unity_assets import AssetSet

SKIP_GROUPS = ("sweat",)
SUPPORTED_MODULES = {"InitialModule", "ShapeModule", "EmissionModule", "SizeModule", "RotationModule", "ColorModule",
                     "ColorBySpeedModule", "VelocityModule", "ClampVelocityModule", "NoiseModule", "UVModule",
                     "TrailModule", "ForceModule", "RotationBySpeedModule", "SizeBySpeedModule", "InheritVelocityModule",
                     "SubModule"}
MAIN_FIELDS = ("lengthInSec", "simulationSpeed", "looping", "prewarm", "startDelay", "moveWithTransform", "scalingMode",
               "randomSeed", "autoRandomSeed")
RENDER_FIELDS = {"m_RenderMode": "mode", "m_LengthScale": "lengthScale", "m_VelocityScale": "velocityScale",
                 "m_CameraVelocityScale": "cameraVelocityScale", "m_MinParticleSize": "minParticleSize",
                 "m_MaxParticleSize": "maxParticleSize", "m_RenderAlignment": "alignment", "m_SortingFudge": "sortingFudge",
                 "m_SortMode": "sortMode", "m_FreeformStretching": "freeformStretching"}
BLEND_ONE, BLEND_SRC_ALPHA, BLEND_ONE_MINUS_SRC_ALPHA = 1, 5, 10


def _slope(value: float) -> float | None:
    """Infinite tangents (stepped keys) are not valid JSON: null means a step."""
    return round(value, 6) if math.isfinite(value) else None


def _keys(curve: dict | None) -> dict | None:
    keys = (curve or {}).get("m_Curve") or []
    if not keys:
        return None
    return {"k": [[round(k["time"], 6), round(k["value"], 6), _slope(k["inSlope"]), _slope(k["outSlope"])] for k in keys],
            "pre": curve.get("m_PreInfinity", 2), "post": curve.get("m_PostInfinity", 2)}


def _color(c: dict) -> list[float]:
    return [round(c["r"], 5), round(c["g"], 5), round(c["b"], 5), round(c["a"], 5)]


def _gradient(g: dict) -> dict:
    colors = [[g[f"ctime{i}"] / 65535, *_color(g[f"key{i}"])[:3]] for i in range(g.get("m_NumColorKeys", 2))]
    alphas = [[g[f"atime{i}"] / 65535, round(g[f"key{i}"]["a"], 5)] for i in range(g.get("m_NumAlphaKeys", 2))]
    return {"mode": g.get("m_Mode", 0), "c": colors, "a": alphas}


def compact(value):
    """TypeTree module -> JSON: MinMaxCurve / MinMaxGradient / vectors compacted, references dropped."""
    if isinstance(value, dict):
        if set(value) == {"m_FileID", "m_PathID"}:
            return None
        if "minMaxState" in value and "scalar" in value:
            # Infinite particle lifetimes are legal in Unity, but bare Infinity
            # causes browsers to reject the entire effects timeline.
            scalar = value["scalar"]
            return {"m": value["minMaxState"], "s": "Infinity" if scalar == math.inf else round(scalar, 6), "n": round(value["minScalar"], 6),
                    "max": _keys(value.get("maxCurve")), "min": _keys(value.get("minCurve"))}
        if "minMaxState" in value and "minColor" in value:
            return {"m": value["minMaxState"], "max": _color(value["maxColor"]), "min": _color(value["minColor"]),
                    "gmax": _gradient(value["maxGradient"]), "gmin": _gradient(value["minGradient"])}
        if "ctime0" in value and "key0" in value:
            return _gradient(value)
        if set(value) <= {"x", "y", "z", "w"} and value:
            return [round(value[k], 6) for k in "xyzw" if k in value]
        if set(value) == {"r", "g", "b", "a"}:
            return _color(value)
        return {k: compact(v) for k, v in value.items() if k not in ("m_GameObject",)}
    if isinstance(value, list):
        return [compact(v) for v in value]
    if isinstance(value, float):
        return round(value, 6)
    return value


def _quat_mul(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
            aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz]


def _rotate(q, v):
    x, y, z, w = q
    u = [x, y, z]
    t = [2 * (u[1] * v[2] - u[2] * v[1]), 2 * (u[2] * v[0] - u[0] * v[2]), 2 * (u[0] * v[1] - u[1] * v[0])]
    return [v[0] + w * t[0] + (u[1] * t[2] - u[2] * t[1]), v[1] + w * t[1] + (u[2] * t[0] - u[0] * t[2]),
            v[2] + w * t[2] + (u[0] * t[1] - u[1] * t[0])]


def world_transform(chain: list[dict]) -> dict:
    """Unity world position / rotation / lossy scale from parent_chain (leaf first)."""
    position, rotation, scale = [0.0, 0.0, 0.0], [0.0, 0.0, 0.0, 1.0], [1.0, 1.0, 1.0]
    for node in reversed(chain):
        local = [p * s for p, s in zip(node["position"], scale)]
        position = [a + b for a, b in zip(position, _rotate(rotation, local))]
        rotation = _quat_mul(rotation, node["rotation"])
        scale = [a * b for a, b in zip(scale, node["scale"])]
    norm = math.sqrt(sum(c * c for c in rotation)) or 1.0
    return {"position": [round(c, 6) for c in position], "rotation": [round(c / norm, 7) for c in rotation],
            "scale": [round(c, 6) for c in scale]}


class EffectExporter:
    def __init__(self, assets: AssetSet, out_dir: Path):
        self.assets = assets
        self.out_dir = out_dir
        self.systems: list[dict] = []
        self.system_index: dict[str, int] = {}
        self.materials: dict[str, dict] = {}
        self.textures: dict[str, str] = {}
        self.issues: list[str] = []

    def texture(self, tex) -> str | None:
        name = self.assets.name(tex)
        if name not in self.textures:
            folder = self.out_dir / "textures"
            folder.mkdir(parents=True, exist_ok=True)
            try:
                tex.read().image.save(folder / f"{name}.png")
            except Exception as error:  # noqa: BLE001 (UnityPy decoders raise many types)
                self.issues.append(f"texture {name}: {error}")
                return None
            self.textures[name] = f"textures/{name}.png"
        return self.textures[name]

    def material(self, material) -> str | None:
        if material is None:
            return None
        tree = self.assets.tree(material)
        name = tree.get("m_Name", "")
        if name in self.materials:
            return name
        props = tree.get("m_SavedProperties", {})
        floats = dict(props.get("m_Floats", []))
        colors = {k: _color(v) for k, v in props.get("m_Colors", [])}
        texture, tiling = None, [1.0, 1.0, 0.0, 0.0]
        for key, env in props.get("m_TexEnvs", []):
            if key != "_BaseMap":
                continue
            tex = self.assets.resolve(env.get("m_Texture"), material)
            texture = self.texture(tex) if tex is not None else None
            tiling = [env["m_Scale"]["x"], env["m_Scale"]["y"], env["m_Offset"]["x"], env["m_Offset"]["y"]]
        src, dst = floats.get("_SrcBlend", BLEND_SRC_ALPHA), floats.get("_DstBlend", BLEND_ONE_MINUS_SRC_ALPHA)
        blend = "add" if dst == BLEND_ONE else "alpha" if dst == BLEND_ONE_MINUS_SRC_ALPHA else "opaque" if dst == 0 else f"{src}/{dst}"
        if src == BLEND_ONE and dst == BLEND_ONE_MINUS_SRC_ALPHA:
            blend = "premultiplied"
        keywords = tree.get("m_ValidKeywords") or (tree.get("m_ShaderKeywords") or "").split()
        self.materials[name] = {
            "texture": texture, "tiling": [round(v, 5) for v in tiling], "blend": blend,
            "color": colors.get("_Color", [1, 1, 1, 1]), "baseColor": colors.get("_BaseColor", [1, 1, 1, 1]),
            "multiplyAlpha": "_MULTIPLY_ALPHA" in keywords, "keywords": keywords,
            "cull": floats.get("_Cull", 0), "queue": tree.get("m_CustomRenderQueue", -1),
        }
        return name

    def system(self, ps) -> int:
        assets = self.assets
        game_object = assets.game_object(ps)
        path = assets.path(game_object)
        if path in self.system_index:
            return self.system_index[path]
        tree = assets.tree(ps)
        renderer = assets.component(game_object, "ParticleSystemRenderer")
        rtree = assets.tree(renderer) if renderer is not None else {}
        materials = [assets.resolve(m, renderer) for m in rtree.get("m_Materials", [])] if renderer is not None else []
        modules = {}
        raw_sub = None
        for name, value in tree.items():
            if not (isinstance(value, dict) and value.get("enabled")):
                continue
            if name == "SubModule":
                raw_sub = value
                continue
            if name not in SUPPORTED_MODULES:
                self.issues.append(f"{path}: {name} not simulated")
            modules[name] = compact({k: v for k, v in value.items() if k != "enabled"})
        render = {alias: compact(rtree.get(key)) for key, alias in RENDER_FIELDS.items() if key in rtree}
        render["enabled"] = bool(rtree.get("m_Enabled", 0)) if renderer is not None else False
        render["material"] = self.material(materials[0]) if materials else None
        render["trailMaterial"] = self.material(materials[1]) if len(materials) > 1 else None
        render["pivot"] = compact(rtree.get("m_Pivot", {"x": 0, "y": 0, "z": 0}))
        render["flip"] = compact(rtree.get("m_Flip", {"x": 0, "y": 0, "z": 0}))
        if render.get("mode") == 4:
            self.issues.append(f"{path}: mesh render mode not drawn")
        entry = {"path": path, "active": bool(assets.tree(game_object).get("m_IsActive", 1)),
                 **world_transform(assets.parent_chain(game_object)),
                 **{k: compact(tree[k]) for k in MAIN_FIELDS if k in tree},
                 "modules": modules, "renderer": render}
        idx = len(self.systems)
        self.system_index[path] = idx
        self.systems.append(entry)
        if raw_sub is not None:
            resolved_subs = []
            for se in raw_sub.get("subEmitters") or []:
                sub_ps = assets.resolve(se.get("emitter"), ps)
                if sub_ps is None:
                    continue
                sub_idx = self.system(sub_ps)
                self.systems[sub_idx]["subEmitter"] = True
                resolved_subs.append({
                    "emitter": sub_idx,
                    "type": int(se.get("type", 0)),
                    "properties": int(se.get("properties", 0)),
                    "emitProbability": round(float(se.get("emitProbability", 1.0)), 6),
                })
            if resolved_subs:
                modules["SubModule"] = {"subEmitters": resolved_subs}
        return idx

    def hierarchy(self, game_object, out: list[int], depth: int = 0):
        """Particle systems under an object, parents first; inactive children are skipped."""
        assets = self.assets
        if depth and not assets.tree(game_object).get("m_IsActive", 1):
            return
        ps = assets.component(game_object, "ParticleSystem")
        if ps is not None:
            out.append(self.system(ps))
        transform = assets.transform(game_object)
        for child in assets.tree(transform).get("m_Children", []):
            child_object = assets.game_object(assets.resolve(child, transform))
            if child_object is not None:
                self.hierarchy(child_object, out, depth + 1)


def export_effects(assets: AssetSet, bundle: str, out_dir: Path) -> tuple[dict | None, dict]:
    report = {"clips": 0, "systems": 0, "skipped": [], "issues": []}
    director = next((d for d in find_directors(assets, bundle) if director_name(assets, d) == "Effect"), None)
    if director is None:
        report["issues"].append("no Effect director")
        return None, report
    exposed = exposed_references(assets, director)
    timeline = assets.resolve(assets.tree(director).get("m_PlayableAsset"), director)
    exporter = EffectExporter(assets, out_dir)
    clips = []

    def walk(pptrs, owner, group=""):
        for pptr in pptrs:
            track = assets.resolve(pptr, owner)
            if track is None:
                continue
            tree = assets.tree(track)
            if tree.get("m_Muted", 0):
                continue
            name = tree.get("m_Name", "")
            top = group or name
            if assets.script_name(track) == "UnityEngine.Timeline.ControlTrack":
                for clip in tree.get("m_Clips", []):
                    asset = assets.resolve(clip.get("m_Asset"), track)
                    fields = assets.tree(asset) if asset is not None else {}
                    source = exposed.get(int((fields.get("sourceGameObject") or {}).get("exposedName", 0) or 0))
                    label = f"{top}/{name}" if group else name
                    if top.startswith(SKIP_GROUPS):
                        report["skipped"].append(f"{label} {clip['m_DisplayName']}")
                        continue
                    if source is None or not fields.get("updateParticle", 1):
                        report["issues"].append(f"{label} {clip['m_DisplayName']}: no particle source")
                        continue
                    systems: list[int] = []
                    exporter.hierarchy(source, systems)
                    seen_sys = set(systems)
                    i_sys = 0
                    while i_sys < len(systems):
                        for se in exporter.systems[systems[i_sys]].get("modules", {}).get("SubModule", {}).get("subEmitters", []):
                            sub_idx = se.get("emitter")
                            if isinstance(sub_idx, int) and sub_idx not in seen_sys:
                                seen_sys.add(sub_idx)
                                systems.append(sub_idx)
                        i_sys += 1
                    if not systems:
                        continue
                    clips.append({"track": label, "name": clip["m_DisplayName"], "start": round(clip["m_Start"], 6),
                                  "duration": round(clip["m_Duration"], 6), "clipIn": round(clip["m_ClipIn"], 6),
                                  "timeScale": clip.get("m_TimeScale", 1.0), "seed": fields.get("particleRandomSeed", 0),
                                  "root": assets.path(source), "systems": systems})
            walk(tree.get("m_Children", []), track, top)

    walk(assets.tree(timeline).get("m_Tracks", []), timeline)
    clips.sort(key=lambda c: c["start"])
    report.update(clips=len(clips), systems=len(exporter.systems), materials=len(exporter.materials),
                  textures=len(exporter.textures))
    report["issues"] += sorted(set(exporter.issues))
    data = {"format": "gakumas-live-effects/1", "space": "unity", "clips": clips, "systems": exporter.systems,
            "materials": exporter.materials}
    return data, report
