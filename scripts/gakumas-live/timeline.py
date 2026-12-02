"""Generic export of a live's PlayableDirectors and Unity Timelines.

Every director in the live bundle becomes one entry with its TimelineAsset, the track tree,
each clip's timing and playable-asset fields, and the scene object each track is bound to.
Asset fields are copied from the TypeTree with object references replaced by short
identities, so custom Campus/VL tracks are exported without knowing their meaning yet.
"""

from __future__ import annotations

from unity_assets import AssetSet

CLIP_TIMING_FIELDS = ("m_Start", "m_ClipIn", "m_Duration", "m_TimeScale", "m_EaseInDuration", "m_EaseOutDuration",
                      "m_BlendInDuration", "m_BlendOutDuration", "m_PreExtrapolationMode", "m_PostExtrapolationMode",
                      "m_PreExtrapolationTime", "m_PostExtrapolationTime", "m_DisplayName")
SKIP_ASSET_FIELDS = {"m_GameObject", "m_Script", "m_Enabled", "m_ObjectHideFlags", "m_CorrespondingSourceObject",
                     "m_PrefabInstance", "m_PrefabAsset", "m_EditorHideFlags", "m_EditorClassIdentifier"}


def is_pptr(value) -> bool:
    return isinstance(value, dict) and set(value.keys()) == {"m_FileID", "m_PathID"}


def plain(assets: AssetSet, value, owner, depth: int = 0, limit: int = 4):
    """TypeTree value with PPtrs replaced by identities; long lists are truncated."""
    if is_pptr(value):
        if not value["m_PathID"]:
            return None
        target = assets.resolve(value, owner)
        return assets.describe(target) if target is not None else {"unresolved": value}
    if isinstance(value, dict):
        if depth >= limit:
            return {"$truncated": "depth"}
        return {k: plain(assets, v, owner, depth + 1, limit) for k, v in value.items() if k not in SKIP_ASSET_FIELDS}
    if isinstance(value, list):
        items = [plain(assets, v, owner, depth + 1, limit) for v in value[:256]]
        if len(value) > 256:
            items.append({"$truncated": len(value)})
        return items
    if isinstance(value, float) and (value != value or value in (float("inf"), float("-inf"))):
        return str(value)
    return value


def exposed_references(assets: AssetSet, director) -> dict[int, object]:
    table = {}
    for name, pptr in assets.tree(director).get("m_ExposedReferences", {}).get("m_References", []):
        target = assets.resolve(pptr, director)
        if target is not None:
            table[int(name)] = target
    return table


def track_bindings(assets: AssetSet, director) -> dict[tuple[int, int], object]:
    """(serialized file id, path id) of a track -> bound scene object."""
    out = {}
    for row in assets.tree(director).get("m_SceneBindings", []):
        track = assets.resolve(row.get("key"), director)
        value = assets.resolve(row.get("value"), director)
        if track is not None:
            out[(id(track.assets_file), track.path_id)] = value
    return out


def export_track(assets: AssetSet, track, bindings: dict, depth: int = 0) -> dict:
    tree = assets.tree(track)
    bound = bindings.get((id(track.assets_file), track.path_id))
    out = {
        "type": assets.script_name(track),
        "name": tree.get("m_Name", ""),
        "muted": bool(tree.get("m_Muted", 0)),
        "binding": assets.describe(bound),
        "clips": [],
        "markers": len(tree.get("m_Markers", {}).get("m_Objects", [])) if isinstance(tree.get("m_Markers"), dict) else 0,
        "children": [],
    }
    extra = {k: plain(assets, v, track, limit=2) for k, v in tree.items()
             if k not in ("m_Clips", "m_Children", "m_Name", "m_Muted", "m_Markers", "m_Parent", "m_Curves",
                          "m_AnimClip", "m_Locked", "m_Version", "m_CustomPlayableFullTypename") and k not in SKIP_ASSET_FIELDS}
    if extra:
        out["fields"] = extra
    for clip in tree.get("m_Clips", []):
        asset = assets.resolve(clip.get("m_Asset"), track)
        row = {k: plain(assets, clip[k], track) for k in CLIP_TIMING_FIELDS if k in clip}
        row["asset"] = assets.describe(asset)
        if asset is not None:
            row["asset_fields"] = plain(assets, assets.tree(asset), asset, limit=3)
        out["clips"].append(row)
    for child_pptr in tree.get("m_Children", []):
        child = assets.resolve(child_pptr, track)
        if child is not None:
            out["children"].append(export_track(assets, child, bindings, depth + 1))
    return out


def find_directors(assets: AssetSet, bundle: str) -> list:
    return [o for o in assets.objects(bundle) if o.type.name == "PlayableDirector"]


def director_name(assets: AssetSet, director) -> str:
    return assets.name(assets.game_object(director))


def export_timelines(assets: AssetSet, bundle: str) -> list[dict]:
    result = []
    for director in find_directors(assets, bundle):
        tree = assets.tree(director)
        timeline = assets.resolve(tree.get("m_PlayableAsset"), director)
        entry = {"director": director_name(assets, director), "path": assets.path(director),
                 "timeline": assets.name(timeline) if timeline is not None else None,
                 "wrap_mode": tree.get("m_WrapMode"), "initial_time": tree.get("m_InitialTime"),
                 "tracks": []}
        if timeline is not None:
            tl = assets.tree(timeline)
            entry["duration_mode"] = tl.get("m_DurationMode")
            entry["fixed_duration"] = tl.get("m_FixedDuration")
            bindings = track_bindings(assets, director)
            for pptr in tl.get("m_Tracks", []):
                track = assets.resolve(pptr, timeline)
                if track is not None:
                    entry["tracks"].append(export_track(assets, track, bindings))
            marker = assets.resolve(tl.get("m_MarkerTrack"), timeline)
            if marker is not None:
                entry["marker_track"] = export_track(assets, marker, bindings)
        result.append(entry)
    return result


def walk_tracks(tracks: list[dict]):
    for track in tracks:
        yield track
        yield from walk_tracks(track["children"])


def track_end(track: dict) -> float:
    ends = [float(c.get("m_Start", 0)) + float(c.get("m_Duration", 0)) for c in track["clips"]]
    return max(ends, default=0.0)
