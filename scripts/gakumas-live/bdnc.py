"""Export Gakumas backup dancer (bdnc) body + face bundles into a skinned glTF 2.0 GLB.

Used by build_live.py when an Actor_NN slot plays a `mot_live_chr_bdnc_*` motion
(e.g. hski-004 backup dancers) so the player can render the actual backup dancer
mesh inside the host's 3D stage scene with the baked Humanoid choreography.
"""
from __future__ import annotations

import io
import json
import struct
from pathlib import Path

import UnityPy
from UnityPy.helpers.MeshHelper import MeshHandler

UnityPy.config.FALLBACK_UNITY_VERSION = "2022.3.21f1"


def _pad4(data: bytes, fill: bytes = b"\x00") -> bytes:
    rem = len(data) & 3
    return data if rem == 0 else data + fill * (4 - rem)


def _unity_mat_to_gltf_col_major(m) -> list[float]:
    """Convert Unity Matrix4x4f (left-handed) to glTF column-major 4x4 (X mirrored): S * M * S."""
    rows = [
        [m.e00, -m.e01, -m.e02, -m.e03],
        [-m.e10, m.e11, m.e12, m.e13],
        [-m.e20, m.e21, m.e22, m.e23],
        [-m.e30, m.e31, m.e32, m.e33],
    ]
    out: list[float] = []
    for c in range(4):
        for r in range(4):
            out.append(float(rows[r][c]))
    return out


def _extract_png(env, preferred_suffix: str) -> bytes | None:
    fallback = None
    for obj in env.objects:
        if obj.type.name != "Texture2D":
            continue
        tex = obj.read()
        name = getattr(tex, "m_Name", "") or ""
        if name.endswith(preferred_suffix):
            buf = io.BytesIO()
            tex.image.save(buf, format="PNG")
            return buf.getvalue()
        if fallback is None and "_col" in name:
            fallback = tex
    if fallback is not None:
        buf = io.BytesIO()
        fallback.image.save(buf, format="PNG")
        return buf.getvalue()
    return None


def _export_shader_textures(env, tex_dir: Path, rel_prefix: str) -> list[str]:
    """Save Gakumas actor shader textures (_sdw, _def, _rma, _rmp, _lyr) as PNGs."""
    saved: list[str] = []
    suffixes = ("_sdw", "_def", "_rma", "_rmp", "_lyr", "_hhl")
    tex_dir.mkdir(parents=True, exist_ok=True)
    for obj in env.objects:
        if obj.type.name != "Texture2D":
            continue
        tex = obj.read()
        name = getattr(tex, "m_Name", "") or ""
        if not name or not any(name.endswith(s) for s in suffixes):
            continue
        out_path = tex_dir / f"{name}.png"
        if not out_path.is_file():
            tex.image.save(out_path, format="PNG")
        rel = f"{rel_prefix}/{name}.png"
        if rel not in saved:
            saved.append(rel)
    return saved


def _build_transform_hierarchy(env) -> tuple[dict[int, dict], list[int]]:
    """Return {path_id: info} and root transform path_ids for all Transforms in env."""
    transforms: dict[int, dict] = {}
    for obj in env.objects:
        if obj.type.name != "Transform":
            continue
        t = obj.read()
        go = t.m_GameObject.read() if t.m_GameObject.path_id else None
        name = getattr(go, "m_Name", "") if go else ""
        lp = t.m_LocalPosition
        lr = t.m_LocalRotation
        ls = t.m_LocalScale
        father_id = t.m_Father.path_id if t.m_Father else 0
        children = [c.path_id for c in (t.m_Children or []) if c.path_id]
        transforms[obj.path_id] = {
            "path_id": obj.path_id,
            "name": name,
            "translation": [-float(lp.x), float(lp.y), float(lp.z)],
            "rotation": [float(lr.x), -float(lr.y), -float(lr.z), float(lr.w)],
            "scale": [float(ls.x), float(ls.y), float(ls.z)],
            "father": father_id,
            "children": children,
        }
    roots = [pid for pid, info in transforms.items() if info["father"] not in transforms]
    return transforms, roots


def export_bdnc_glb(bundles_dir: Path, out_glb: Path, model_id: str = "bdnc-cstm-0000") -> dict | None:
    """Export mdl_chr_<model_id>_body (+ optional _face) to a skinned GLB.

    Prefers a Unity gakumas-pmx-workflow export (bdnc-pmx-export/<model_id>.glb +
    Texture2D/) when present next to bundles_dir, because Unity's HskiGlbExporter
    and RestoreFace preserve packed _gakumas_vertex_color and split face meshes.
    """
    pmx_export_dir = bundles_dir.parent / "bdnc-pmx-export"
    pmx_glb = pmx_export_dir / f"{model_id}.glb"
    pmx_tex_dir = pmx_export_dir / "Texture2D"
    if pmx_glb.is_file():
        import shutil
        out_glb.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(pmx_glb, out_glb)
        tex_out = out_glb.parent / "textures"
        tex_out.mkdir(parents=True, exist_ok=True)
        shader_textures: list[str] = []
        suffixes = ("_sdw.png", "_def.png", "_rma.png", "_rmp.png", "_lyr.png", "_hhl.png")
        if pmx_tex_dir.is_dir():
            for src in sorted(pmx_tex_dir.glob("*.png")):
                if any(src.name.lower().endswith(s) for s in suffixes):
                    shutil.copy2(src, tex_out / src.name)
                    shader_textures.append(f"{out_glb.parent.name}/textures/{src.name}")
        return {
            "model": model_id,
            "file": out_glb.name,
            "source": "gakumas-pmx-workflow",
            "hasFace": True,
            "textures": sorted(shader_textures),
            "bytes": out_glb.stat().st_size,
        }

    body_path = bundles_dir / f"mdl_chr_{model_id}_body"
    face_path = bundles_dir / f"mdl_chr_{model_id}_face"
    if not body_path.is_file():
        return None

    body_env = UnityPy.load(str(body_path))
    smr = next((o.read() for o in body_env.objects if o.type.name == "SkinnedMeshRenderer"), None)
    body_mesh = next((o.read() for o in body_env.objects if o.type.name == "Mesh"), None)
    if smr is None or body_mesh is None:
        return None

    transforms, roots = _build_transform_hierarchy(body_env)
    # Build glTF node list from the Transform hierarchy.
    pid_to_node: dict[int, int] = {}
    nodes: list[dict] = []

    def add_transform(pid: int) -> int:
        if pid in pid_to_node:
            return pid_to_node[pid]
        info = transforms[pid]
        idx = len(nodes)
        pid_to_node[pid] = idx
        node: dict = {
            "name": info["name"],
            "translation": info["translation"],
            "rotation": info["rotation"],
            "scale": info["scale"],
        }
        nodes.append(node)
        child_indices = [add_transform(cid) for cid in info["children"] if cid in transforms]
        if child_indices:
            node["children"] = child_indices
        return idx

    root_nodes = [add_transform(r) for r in roots]

    # Map SMR bones to glTF node indices.
    joint_nodes: list[int] = []
    head_joint_index: int | None = None
    for j_idx, bone_ptr in enumerate(smr.m_Bones):
        pid = bone_ptr.path_id
        if pid not in pid_to_node:
            raise ValueError(f"bdnc bone transform {pid} missing from hierarchy")
        node_idx = pid_to_node[pid]
        joint_nodes.append(node_idx)
        if nodes[node_idx].get("name") == "Head" and head_joint_index is None:
            head_joint_index = j_idx

    # Binary buffer accumulator.
    blob = bytearray()
    buffer_views: list[dict] = []
    accessors: list[dict] = []
    images: list[dict] = []
    textures: list[dict] = []
    materials: list[dict] = []

    def append_view(raw: bytes, target: int | None = None) -> int:
        nonlocal blob
        while len(blob) & 3:
            blob.append(0)
        offset = len(blob)
        blob.extend(raw)
        bv: dict = {"buffer": 0, "byteOffset": offset, "byteLength": len(raw)}
        if target is not None:
            bv["target"] = target
        idx = len(buffer_views)
        buffer_views.append(bv)
        return idx

    def append_accessor(raw: bytes, component_type: int, count: int, acc_type: str,
                        target: int | None = None, minmax: tuple[list[float], list[float]] | None = None) -> int:
        bv_idx = append_view(raw, target=target)
        acc: dict = {
            "bufferView": bv_idx,
            "componentType": component_type,
            "count": count,
            "type": acc_type,
        }
        if minmax is not None:
            acc["min"] = minmax[0]
            acc["max"] = minmax[1]
        idx = len(accessors)
        accessors.append(acc)
        return idx

    def add_material(name: str, png_bytes: bytes | None, tex_name: str = "") -> int:
        mat: dict = {
            "name": name,
            "pbrMetallicRoughness": {
                "baseColorFactor": [1.0, 1.0, 1.0, 1.0],
                "metallicFactor": 0.0,
                "roughnessFactor": 0.85,
            },
            "doubleSided": False,
        }
        if png_bytes:
            bv_idx = append_view(png_bytes)
            img_idx = len(images)
            images.append({"bufferView": bv_idx, "mimeType": "image/png", **({"name": tex_name} if tex_name else {})})
            tex_idx = len(textures)
            textures.append({"source": img_idx, "sampler": 0, **({"name": tex_name} if tex_name else {})})
            mat["pbrMetallicRoughness"]["baseColorTexture"] = {"index": tex_idx}
        idx = len(materials)
        materials.append(mat)
        return idx

    def pack_mesh_primitive(mesh_obj, mat_idx: int, fixed_joint: int | None = None) -> dict:
        handler = MeshHandler(mesh_obj)
        handler.process()
        vcount = len(handler.m_Vertices)

        pos_floats: list[float] = []
        min_v = [1e9, 1e9, 1e9]
        max_v = [-1e9, -1e9, -1e9]
        for vx, vy, vz in handler.m_Vertices:
            gx, gy, gz = -float(vx), float(vy), float(vz)
            pos_floats.extend((gx, gy, gz))
            if gx < min_v[0]: min_v[0] = gx
            if gy < min_v[1]: min_v[1] = gy
            if gz < min_v[2]: min_v[2] = gz
            if gx > max_v[0]: max_v[0] = gx
            if gy > max_v[1]: max_v[1] = gy
            if gz > max_v[2]: max_v[2] = gz
        pos_acc = append_accessor(
            struct.pack(f"<{len(pos_floats)}f", *pos_floats),
            5126, vcount, "VEC3", target=34962, minmax=(min_v, max_v),
        )

        attrs: dict[str, int] = {"POSITION": pos_acc}

        if handler.m_Normals and len(handler.m_Normals) == vcount:
            norm_floats: list[float] = []
            for nx, ny, nz in handler.m_Normals:
                norm_floats.extend((-float(nx), float(ny), float(nz)))
            attrs["NORMAL"] = append_accessor(
                struct.pack(f"<{len(norm_floats)}f", *norm_floats),
                5126, vcount, "VEC3", target=34962,
            )

        if handler.m_UV0 and len(handler.m_UV0) == vcount:
            uv_floats: list[float] = []
            for uv in handler.m_UV0:
                uv_floats.extend((float(uv[0]), 1.0 - float(uv[1])))
            attrs["TEXCOORD_0"] = append_accessor(
                struct.pack(f"<{len(uv_floats)}f", *uv_floats),
                5126, vcount, "VEC2", target=34962,
            )

        joints_u16: list[int] = []
        weights_f32: list[float] = []
        if fixed_joint is not None:
            for _ in range(vcount):
                joints_u16.extend((fixed_joint, 0, 0, 0))
                weights_f32.extend((1.0, 0.0, 0.0, 0.0))
        else:
            for bi, bw in zip(handler.m_BoneIndices, handler.m_BoneWeights):
                w0, w1, w2, w3 = float(bw[0]), float(bw[1]), float(bw[2]), float(bw[3])
                total = w0 + w1 + w2 + w3
                if total > 1e-6:
                    inv = 1.0 / total
                    w0, w1, w2, w3 = w0 * inv, w1 * inv, w2 * inv, w3 * inv
                else:
                    w0, w1, w2, w3 = 1.0, 0.0, 0.0, 0.0
                joints_u16.extend((int(bi[0]), int(bi[1]), int(bi[2]), int(bi[3])))
                weights_f32.extend((w0, w1, w2, w3))

        attrs["JOINTS_0"] = append_accessor(
            struct.pack(f"<{len(joints_u16)}H", *joints_u16),
            5123, vcount, "VEC4", target=34962,
        )
        attrs["WEIGHTS_0"] = append_accessor(
            struct.pack(f"<{len(weights_f32)}f", *weights_f32),
            5126, vcount, "VEC4", target=34962,
        )

        # Reverse triangle winding (i0, i2, i1) to match X-mirror.
        raw_idx = handler.m_IndexBuffer
        tri_count = len(raw_idx) // 3
        flipped_idx: list[int] = []
        for t in range(tri_count):
            i0, i1, i2 = int(raw_idx[t * 3]), int(raw_idx[t * 3 + 1]), int(raw_idx[t * 3 + 2])
            flipped_idx.extend((i0, i2, i1))
        if vcount <= 65535:
            idx_acc = append_accessor(
                struct.pack(f"<{len(flipped_idx)}H", *flipped_idx),
                5123, len(flipped_idx), "SCALAR", target=34963,
            )
        else:
            idx_acc = append_accessor(
                struct.pack(f"<{len(flipped_idx)}I", *flipped_idx),
                5125, len(flipped_idx), "SCALAR", target=34963,
            )

        return {"attributes": attrs, "indices": idx_acc, "material": mat_idx}

    # Inverse bind matrices for the skin.
    ibm_floats: list[float] = []
    for mat in body_mesh.m_BindPose:
        ibm_floats.extend(_unity_mat_to_gltf_col_major(mat))
    ibm_acc = append_accessor(
        struct.pack(f"<{len(ibm_floats)}f", *ibm_floats),
        5126, len(joint_nodes), "MAT4",
    )

    tex_dir = out_glb.parent / "textures"
    shader_textures = _export_shader_textures(body_env, tex_dir, f"{out_glb.parent.name}/textures")

    body_mat_idx = add_material("m_bdy", _extract_png(body_env, "_bdy_col"), f"t_chr_{model_id}_bdy_col.png")
    primitives = [pack_mesh_primitive(body_mesh, body_mat_idx, fixed_joint=None)]

    has_face = False
    if face_path.is_file() and head_joint_index is not None:
        face_env = UnityPy.load(str(face_path))
        face_mesh = next((o.read() for o in face_env.objects if o.type.name == "Mesh"), None)
        if face_mesh is not None:
            for rel in _export_shader_textures(face_env, tex_dir, f"{out_glb.parent.name}/textures"):
                if rel not in shader_textures:
                    shader_textures.append(rel)
            face_mat_idx = add_material("m_fce", _extract_png(face_env, "_fce_col"), f"t_chr_{model_id}_fce_col.png")
            primitives.append(pack_mesh_primitive(face_mesh, face_mat_idx, fixed_joint=head_joint_index))
            has_face = True

    mesh_node_idx = len(nodes)
    nodes.append({"name": "bdnc_mesh", "mesh": 0, "skin": 0})
    scene_nodes = root_nodes + [mesh_node_idx]

    bin_bytes = _pad4(bytes(blob), b"\x00")
    gltf = {
        "asset": {"version": "2.0", "generator": "gakumas-live/bdnc"},
        "scene": 0,
        "scenes": [{"name": model_id, "nodes": scene_nodes}],
        "nodes": nodes,
        "meshes": [{"name": model_id, "primitives": primitives}],
        "skins": [{"name": f"{model_id}_skin", "inverseBindMatrices": ibm_acc, "joints": joint_nodes}],
        "materials": materials,
        "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}],
        "textures": textures,
        "images": images,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_bytes)}],
    }

    json_bytes = _pad4(json.dumps(gltf, separators=(",", ":")).encode("utf-8"), b" ")
    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_bytes)
    out_glb.parent.mkdir(parents=True, exist_ok=True)
    with out_glb.open("wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total_len))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(bin_bytes), 0x004E4942))
        f.write(bin_bytes)

    return {
        "model": model_id,
        "file": out_glb.name,
        "joints": len(joint_nodes),
        "hasFace": has_face,
        "textures": sorted(shader_textures),
        "bytes": total_len,
    }
