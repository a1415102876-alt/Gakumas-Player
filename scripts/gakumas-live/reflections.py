"""Planar floor reflections (VL.Rendering.PlanarReflection) of the live's environment.

The env bundle (env_3d_live_<stage>-noon) places PlanarReflection components under
Lighting&PostEffects/GILight. Decompiled behaviour (PlanarReflectionUtility
.RenderPlanarReflection, PlanarReflectionEntityManager.UpdateChunk / CreateBoxMesh):

- each component is a plane through its transform (normal = transform up) and a receiver
  box: a unit cube scaled to (size.x, 0.05, size.y), so floor pixels within 2.5 cm of the
  plane and inside the rect take the reflection (maskType 0 = box; 1 would use `mesh`);
- the box is drawn twice into the stencil, then the renderers in `layerMask` and the render
  queue range are drawn with the camera mirrored in the plane and an oblique near plane
  (Camera.CalculateObliqueMatrix) into a downscaled target (`fullResolution` off);
- deferred lighting (DeferredLights.ExecutePlanarReflection) uses it for the marked pixels'
  environment reflection.

Positions are converted to glTF (X mirrored) like the rest of the live data.
"""

from __future__ import annotations

from equipment import Hierarchy
from unity_assets import AssetSet

PLANAR_REFLECTION = "VL.Rendering.PlanarReflection"
BOX_HALF_HEIGHT = 0.025  # CreateBoxMesh +-0.5 scaled by 0.05


def _apply(m, v, w):
    return [sum(m[r][c] * (v[c] if c < 3 else w) for c in range(4)) for r in range(3)]


def build_reflections(assets: AssetSet, bundle: str) -> tuple[list[dict], dict]:
    hierarchy = Hierarchy(assets)
    planes = []
    for obj in assets.objects(bundle):
        if obj.type.name != "MonoBehaviour" or assets.script_name(obj) != PLANAR_REFLECTION:
            continue
        tree = assets.tree(obj)
        game_object = assets.game_object(obj)
        if not tree.get("m_Enabled", 1) or (game_object is not None and not assets.tree(game_object).get("m_IsActive", 1)):
            continue
        world = hierarchy.world(hierarchy.transform_of(obj))
        origin = _apply(world, [0, 0, 0], 1)
        right = _apply(world, [1, 0, 0], 0)
        up = _apply(world, [0, 1, 0], 0)
        forward = _apply(world, [0, 0, 1], 0)
        size = tree.get("size") or {}
        planes.append({
            "name": assets.path(obj),
            # glTF: X mirrored on points and directions
            "position": [round(-origin[0], 5), round(origin[1], 5), round(origin[2], 5)],
            "right": [round(-right[0], 6), round(right[1], 6), round(right[2], 6)],
            "normal": [round(-up[0], 6), round(up[1], 6), round(up[2], 6)],
            "forward": [round(-forward[0], 6), round(forward[1], 6), round(forward[2], 6)],
            "size": [round(float(size.get("x", 0)), 5), round(float(size.get("y", 0)), 5)],
            "halfHeight": BOX_HALF_HEIGHT,
            "maskType": int(tree.get("maskType", 0)),
            "fullResolution": bool(tree.get("fullResolution", 0)),
            "layerMask": int((tree.get("layerMask") or {}).get("m_Bits", 0)),
            "renderQueue": [int(tree.get("minimumRenderQueue", 0)), int(tree.get("maximumRenderQueue", 5000))],
            "renderingLayerMask": int(tree.get("renderingLayerMask", 0)),
        })
    planes.sort(key=lambda plane: plane["name"])
    return planes, {"planes": len(planes), "names": [plane["name"] for plane in planes]}
