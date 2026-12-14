"""Convert one Gakumas live into gakumas-live/1 data for gakumas-live-player.html.

    python scripts/gakumas-live/build_live.py --bundles output/gakumas-live/bundles --live fktn-001 \
        --out output/gakumas-live/fktn-001 \
        --motion-samples output/gakumas-live/motion-batch/samples --rest output/gakumas-live/motion-batch/rest.json \
        --stage-dir G:/SillyTavern/SillyTavern/public/mmd-dialogue-stage/scenes/env_3d_live_fktn001-00-noon \
        --face-models output/outfit-export-full-20261122/assets

Inputs:
- deobfuscated bundles named by asset name (scripts/extract-cached-outfit-bundles.py or
  GkmasObjectManager); the main bundle is tln_live_<live>;
- the motion workbench bake of each actor's body clip (samples/<clip>/samples.json);
- the stage exported by tools/gakumas-scene-export (scene.json + scene.glb + textures).
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import re
import shutil
import sys
import time
import wave
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from faces import build_faces
from actors import build_actors  # noqa: E402
from camera import build_camera, find_sensor  # noqa: E402
from deco import export_deco  # noqa: E402
from equipment import build_equipment  # noqa: E402
from actor_props import build_actor_props  # noqa: E402
from motion import build_motion  # noqa: E402
from prefab_geometry import export_prefab  # noqa: E402
from volumes import build_volumes  # noqa: E402
from reflections import build_reflections  # noqa: E402
from lights import build_lights  # noqa: E402
from props import build_props  # noqa: E402
from monitor import build_monitor  # noqa: E402
from crowd import build_crowd  # noqa: E402
from bdnc import export_bdnc_glb  # noqa: E402
from effects import export_effects  # noqa: E402
from timeline import export_timelines, track_end, walk_tracks  # noqa: E402
from unity_assets import AssetSet  # noqa: E402

# Physical sensor of the Game3DManager brain camera, read from an F9 live capture
# (frames.jsonl: sensor_size 56.401466 x 24). The brain camera is created at runtime and
# is not part of the live bundle.
DEFAULT_SENSOR = (56.401466, 24.0)
DEFAULT_SCENE_EXPORT_TOOL = Path("G:/SillyTavern/SillyTavern/tools/gakumas-scene-export")
IDOL_BY_PREFIX = {"fktn": "fktn", "hski": "hski", "ttmr": "ttmr", "amao": "amao", "kllj": "kllj", "kcna": "kcna",
                  "ssmk": "ssmk", "shro": "shro", "hrnm": "hrnm", "hume": "hume", "hmsz": "hmsz", "jsna": "jsna", "atbm": "atbm",
                  "hkne": "hkne"}


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def write_json(path: Path, value, indent=None):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=indent, separators=None if indent else (",", ":")) + "\n",
                    encoding="utf-8")


def summarize(timelines: list[dict]) -> list[dict]:
    rows = []
    for entry in timelines:
        tracks = list(walk_tracks(entry["tracks"]))
        kinds = {}
        for track in tracks:
            kinds[track["type"]] = kinds.get(track["type"], 0) + 1
        rows.append({"director": entry["director"], "timeline": entry["timeline"], "tracks": len(tracks),
                     "clips": sum(len(t["clips"]) for t in tracks),
                     "end": round(max([track_end(t) for t in tracks] + [0.0]), 4),
                     "track_types": dict(sorted(kinds.items(), key=lambda kv: -kv[1]))})
    return rows


def audio_clip_name(timelines: list[dict], live: str) -> str:
    """BGM clip the timeline actually references, e.g. sud_music_live_all-011-kllj_true-001."""
    prefix = f"sud_music_live_{live}-"
    for entry in timelines:
        if entry.get("director") != "Audio":
            continue
        for track in walk_tracks(entry.get("tracks") or []):
            if "AudioTrack" not in (track.get("type") or ""):
                continue
            for clip in track.get("clips") or []:
                nested = (clip.get("asset_fields") or {}).get("m_Clip") or {}
                name = nested.get("name") or clip.get("m_DisplayName") or ""
                if name.startswith(prefix):
                    return name
    return ""


def performer_from_timelines(timelines: list[dict], live: str) -> str:
    """Idol id encoded in the BGM clip name. Common (cmmn) choreography has none of its own."""
    name = audio_clip_name(timelines, live)
    prefix = f"sud_music_live_{live}-"
    if not name.startswith(prefix):
        return ""
    idol = name[len(prefix):].split("_", 1)[0]
    return idol if idol in IDOL_BY_PREFIX else ""


def audio_track_timing(timelines: list[dict]) -> tuple[float, float]:
    """Unity AudioTrack placement: liveTime = start + (fileTime - clipIn)."""
    for entry in timelines:
        if entry.get("director") != "Audio":
            continue
        for track in walk_tracks(entry.get("tracks") or []):
            if "AudioTrack" not in (track.get("type") or ""):
                continue
            for clip in track.get("clips") or []:
                return float(clip.get("m_Start") or 0.0), float(clip.get("m_ClipIn") or 0.0)
    return 0.0, 0.0


def align_audio_wav(data: bytes, start: float, clip_in: float) -> tuple[bytes, dict]:
    """Pad / trim so wav time equals Live time (silence until start, then clip from clipIn)."""
    with wave.open(io.BytesIO(data)) as handle:
        channels, width, rate, frames = handle.getnchannels(), handle.getsampwidth(), handle.getframerate(), handle.getnframes()
        raw = handle.readframes(frames)
    frame = channels * width
    drop = min(frames, max(0, int(round(clip_in * rate))))
    lead = max(0, int(round(start * rate)))
    body = raw[drop * frame:]
    aligned = (b"\x00" * (lead * frame)) + body
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as handle:
        handle.setnchannels(channels)
        handle.setsampwidth(width)
        handle.setframerate(rate)
        handle.writeframes(aligned)
    seconds = (lead + max(0, frames - drop)) / rate
    return buffer.getvalue(), {
        "start": round(start, 6),
        "clipIn": round(clip_in, 6),
        "aligned": True,
        "leadSeconds": round(lead / rate, 6),
        "sourceSeconds": round(frames / rate, 6),
        "seconds": round(seconds, 4),
    }


def export_audio(bundles: Path, live: str, out: Path, timelines: list[dict] | None = None, preferred: str = "") -> dict | None:
    """Full-length song: sud_music_live_<live>-<idol>_true-001 (the normal-* variants are shorter cuts).

    The Audio director often places the clip after Live t=0 (and may skip into the file with
    m_ClipIn). The player uses audio.currentTime as Live time, so the wav is rewritten with
    leading silence and the clipIn prefix dropped.
    """
    import UnityPy  # noqa: WPS433 (UnityPy is configured by unity_assets)

    start, clip_in = audio_track_timing(timelines or [])
    candidates = sorted(bundles.glob(f"sud_music_live_{live}-*_true-001")) or sorted(bundles.glob(f"sud_music_live_{live}-*"))
    if preferred:
        candidates = [path for path in candidates if path.name == preferred] + [path for path in candidates if path.name != preferred]
    for path in candidates:
        data = path.read_bytes()
        if data[:4] == b"RIFF":
            aligned, timing = align_audio_wav(data, start, clip_in)
            out.write_bytes(aligned)
            return {"bundle": path.name, "file": out.name, **timing}
        env = UnityPy.load(str(path))
        for obj in env.objects:
            if obj.type.name != "AudioClip":
                continue
            for _name, data in obj.read().samples.items():
                aligned, timing = align_audio_wav(data, start, clip_in)
                out.write_bytes(aligned)
                return {"bundle": path.name, "file": out.name, **timing}
    return None


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--bundles", type=Path, required=True)
    parser.add_argument("--live", required=True, help="live id, e.g. fktn-001 (main bundle tln_live_<live>)")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--face-models", type=Path, help="directory of mdl_chr_<idol>-base-0000_face bundles")
    parser.add_argument("--motion-samples", type=Path, help="motion workbench samples/ folder")
    parser.add_argument("--rest", type=Path, help="motion workbench rest.json (bake rest pose)")
    parser.add_argument("--stage-dir", type=Path, help="exported scene folder (scene.json, scene.glb, textures/)")
    parser.add_argument("--stage-layout", default="overview")
    parser.add_argument("--fps", type=int, default=60)
    parser.add_argument("--sensor", help="override physical sensor size in mm, e.g. 56.4,24")
    parser.add_argument("--scene-export-tool", type=Path, default=DEFAULT_SCENE_EXPORT_TOOL,
                        help="SillyTavern/tools/gakumas-scene-export, used to export the prefab rig to GLB")
    parser.add_argument("--skip-prefab-geometry", action="store_true", help="do not export the rig / props GLB")
    args = parser.parse_args()

    started = time.time()
    main_name = f"tln_live_{args.live}"
    main_path = args.bundles / main_name
    if not main_path.is_file():
        print(f"missing {main_path}", file=sys.stderr)
        return 1
    # The live bundle plus the actor layout and motion-define bundles it references.
    crowd_key = args.live.replace("-", "")
    crowd_sources = [*args.bundles.glob("crw_layout_env_3d_live_*"),
                     *args.bundles.glob("crw_mdl_mix_*"),
                     *args.bundles.glob("crw_mot_live_audience_*")]
    extra = sorted({*args.bundles.glob(f"mot_live_{args.live}_in_layout"),
                    *args.bundles.glob(f"mot_live_chr_*_{args.live}_*_in"),
                    *args.bundles.glob(f"eff_cav_mov_{args.live}"),  # Monitor video clip (reported, not shown)
                    *(p for p in crowd_sources if p.is_file())})
    paths = [main_path] + [p for p in extra if p.is_file()]
    assets = AssetSet(paths)
    args.out.mkdir(parents=True, exist_ok=True)
    report = {"live": args.live, "bundles_loaded": [p.name for p in paths], "issues": []}

    timelines = export_timelines(assets, main_name)
    write_json(args.out / "timeline.json", {"format": "gakumas-timeline/1", "live": args.live, "directors": timelines})

    if args.sensor:
        sensor, sensor_source = tuple(float(v) for v in args.sensor.split(",")), "--sensor"
    else:
        found = find_sensor(assets)
        sensor, sensor_source = (found if found else (DEFAULT_SENSOR, "default: Game3DManager camera in an F9 capture"))
    camera, camera_report = build_camera(assets, main_name, fps=args.fps, sensor=sensor, sensor_source=sensor_source)
    write_json(args.out / "camera.json", camera)
    report["camera"] = camera_report

    actors, actor_report = build_actors(assets, main_name, args.fps, camera["duration"])
    report["actors"] = actor_report
    sung_by = performer_from_timelines(timelines, args.live)
    # cmmn choreography has no idol of its own. The actor still defaults to fktn
    # when the BGM name does not name one, and that face model has the same blendshape slots.
    faces = build_faces(assets, main_name, args.face_models or args.bundles, sung_by or "fktn")
    bdnc_info = None
    live_actors = []
    for actor in actors:
        entry = {"slot": actor["slot"], "body_clip": actor["body_clip"], "face_clip": actor["face_clip"],
                 "motion_define": actor["motion_define"], "root": actor.get("root")}
        if actor["slot"] in faces:
            entry["face"] = f"face-{actor['slot']}.json"
            write_json(args.out / entry["face"], faces[actor["slot"]])
        prefix = (actor["motion_define"] or "").split("_")
        key = prefix[3] if len(prefix) > 3 else ""
        if key == "bdnc":
            if bdnc_info is None:
                bdnc_info = export_bdnc_glb(args.bundles, args.out / "bdnc" / "bdnc.glb") or False
            if bdnc_info:
                entry["idol"] = "bdnc"
                entry["role"] = "backup"
                entry["model"] = "bdnc/bdnc.glb"
                if bdnc_info.get("textures"):
                    entry["textures"] = bdnc_info["textures"]
                report["bdnc"] = bdnc_info
            else:
                entry["idol"] = sung_by or "fktn"
                entry["role"] = "backup"
        else:
            entry["idol"] = IDOL_BY_PREFIX.get(key) or sung_by or "fktn"
        clip_name = re.sub(r" \d+$", "", actor["body_clip"] or "")
        samples = args.motion_samples / clip_name / "samples.json" if args.motion_samples and clip_name else None
        if samples and samples.is_file():
            name = f"motion/{actor['slot'].lower()}.bin"
            info = build_motion(samples, args.rest, args.out / name, fps=args.fps, frame_count=camera["frame_count"])
            entry.update({"motion": name, "bones": info["bones"], "bakeRestHips": info["rest_hips"]})
            report.setdefault("motion", []).append({k: v for k, v in info.items() if k != "bones"})
        else:
            report["issues"].append(f"{actor['slot']}: no baked samples for {actor['body_clip']} (run the motion workbench bake)")
        live_actors.append(entry)

    audio = export_audio(args.bundles, args.live, args.out / "audio.wav", timelines, audio_clip_name(timelines, args.live))
    if audio is None:
        report["issues"].append("no sud_music_live bundle for this live")
    else:
        report["audio"] = {k: audio[k] for k in ("bundle", "start", "clipIn", "leadSeconds", "sourceSeconds", "seconds") if k in audio}

    stage = None
    if args.stage_dir and (args.stage_dir / "scene.json").is_file():
        target = args.out / "stage"
        if target.exists():
            shutil.rmtree(target)
        shutil.copytree(args.stage_dir, target, ignore=shutil.ignore_patterns("probe-view.png"))
        stage = {"scene": "stage/scene.json", "layout": args.stage_layout, "source": args.stage_dir.name}
    else:
        report["issues"].append("no exported stage (tools/gakumas-scene-export) given with --stage-dir")

    # Planar floor reflections live in the stage's env bundle (same name as the exported stage).
    reflections = None
    env_bundle = args.bundles / args.stage_dir.name if args.stage_dir else None
    if env_bundle and env_bundle.is_file():
        planes, reflections_report = build_reflections(AssetSet([env_bundle]), env_bundle.name)
        report["reflections"] = reflections_report
        if planes:
            reflections = "reflections.json"
            write_json(args.out / reflections, {"format": "gakumas-live-reflections/1", "planes": planes})
    elif args.stage_dir:
        report["issues"].append(f"no env bundle {args.stage_dir.name} next to the live bundle (floor reflections skipped)")

    volumes, volumes_report = build_volumes(assets, main_name)
    report["volumes"] = volumes_report
    write_json(args.out / "volumes.json", volumes)

    deco, deco_report = export_deco(assets, main_name, camera["duration"], fps=args.fps)
    write_json(args.out / "deco.json", deco)
    report["deco"] = deco_report

    # Monitor canvas (bulb colours): uv2 of the stage's CanvasEmission meshes comes from the
    # stage-parts bundles next to the live bundle.
    parts = sorted(p for p in args.bundles.glob("fbx_mdl_env_stg-parts_*") if p.is_file())
    crowd_layout = next((p.name for p in paths if p.name.startswith(f"crw_layout_env_3d_live_{crowd_key}-")), None)
    # The crowd model bundle the live depends on (fktn-001: crw_mdl_mix_00-00_01, hski-001: _02).
    crowd_model = next((name for name in sorted(assets.bundles) if name.startswith("crw_mdl_mix_")), None)
    crowd = build_crowd(assets, main_name, crowd_layout, crowd_model, args.out)
    if crowd:
        write_json(args.out / "crowd.json", crowd)
        report["crowd"] = {"people": len(crowd["people"]), "variants": len(crowd["variants"]),
                           "penlightSegments": len(crowd["penlightColors"])}
    else:
        report.setdefault("issues", []).append("crowd layout/model unavailable, crowd skipped")

    effects, effects_report = export_effects(assets, main_name, args.out / "effects")
    report["effects"] = effects_report
    if effects is not None:
        write_json(args.out / "effects" / "effects.json", effects)

    equipment, equipment_report = build_equipment(assets, main_name, args.out)
    report["equipment"] = equipment_report
    if equipment is not None:
        write_json(args.out / "equipment.json", equipment)
    # Real-time stage lights: equipment reallight-* (evaluated by the player from equipment.json)
    # and the Light / Gobo directors' RealLight spots, baked to lights.bin.
    lights_meta, lights_blob, lights_report = build_lights(assets, main_name, camera["duration"], equipment, out_dir=args.out)
    write_json(args.out / "lights.json", lights_meta)
    (args.out / lights_meta["file"]).write_bytes(lights_blob)
    report["lights"] = {k: v for k, v in lights_report.items() if k != "lights"}
    # Animated props (doors, moving monitors, camera crane / dolly) driven by AnimationTracks.
    props_meta, props_blob, props_report = build_props(assets, main_name, camera["duration"])
    props_file = None
    if props_meta["nodes"]:
        write_json(args.out / "props.json", props_meta)
        (args.out / props_meta["file"]).write_bytes(props_blob)
        props_file = "props.json"
    report["props"] = props_report
    prefab = None
    if not args.skip_prefab_geometry:
        if (args.scene_export_tool / "export_scene.py").is_file():
            target = args.out / "prefab"
            if target.exists():
                shutil.rmtree(target)
            try:
                prefab = export_prefab(args.bundles, main_name, target, args.scene_export_tool)
                prefab["scene"] = "prefab/scene.json"
            except RuntimeError as error:
                report["issues"].append(f"prefab geometry: {error}")
        else:
            report["issues"].append(f"no scene exporter at {args.scene_export_tool} (prefab rig not exported)")
    report["prefab"] = prefab

    # Monitor canvas, after the prefab export: CanvasEmission meshes of the stage and of the
    # prefab (elevator LED rims, cmn-parts bundles) sample it at their uv2.
    # Only this live's cmn-parts (the folder holds every downloaded live's; mesh names repeat).
    parts += sorted(p for p in args.bundles.glob(f"fbx_mdl_env_cmn-parts_live-{args.live.replace('-', '')}*") if p.is_file())
    monitor, monitor_report = build_monitor(assets, main_name, args.out, camera["duration"],
                                            args.out / "stage" if stage else None, parts,
                                            args.out / "prefab" if prefab else None)
    report["monitor"] = monitor_report

    # Idol props from the motion define (microphone, stand, ...): field / hand constraint
    # weights and transforms per frame, and each prop prefab as GLB.
    actor_props, actor_props_blob, actor_props_report = build_actor_props(
        assets, live_actors, args.bundles, args.out, args.scene_export_tool, args.fps, camera["frame_count"],
        export_meshes=not args.skip_prefab_geometry)
    report["actorProps"] = actor_props_report
    report["issues"] += actor_props_report["issues"]
    if actor_props is not None:
        write_json(args.out / "actor-props.json", actor_props)
        (args.out / actor_props["file"]).write_bytes(actor_props_blob)

    summary = summarize(timelines)
    live = {
        "format": "gakumas-live/1",
        "live": args.live,
        "fps": args.fps,
        "frames": camera["frame_count"],
        "duration": camera["duration"],
        "audio": audio["file"] if audio else None,
        # AudioTrack placement on the Live timeline. The wav is aligned so currentTime == Live time.
        "audioStart": audio.get("start", 0.0) if audio else 0.0,
        "audioClipIn": audio.get("clipIn", 0.0) if audio else 0.0,
        "audioAligned": True if audio else False,
        "stage": stage,
        "prefab": {"scene": prefab["scene"], "glb": "prefab/scene.glb"} if prefab else None,
        "equipment": "equipment.json" if equipment is not None else None,
        "volumes": "volumes.json",
        "reflections": reflections,
        "lights": "lights.json",
        "props": props_file,
        "actorProps": "actor-props.json" if actor_props is not None else None,
        "deco": "deco.json" if deco.get("tracks") else None,
        "monitor": "monitor/monitor.json" if monitor is not None else None,
        "crowd": "crowd.json" if crowd else None,
        "effects": "effects/effects.json" if effects is not None else None,
        "camera": "camera.json",
        "timeline": "timeline.json",
        "actors": live_actors,
        "directors": summary,
        "sources": [{"bundle": p.name, "sha256": sha256(p), "size": p.stat().st_size} for p in paths],
        "not_yet_converted": ["facial decals and independent lip sync",
                              "real lights on the idol (Light director, LiveLightComponent), directional key light",
                              "equipment rotate / look-at modes, flare atlas sprites, crane and prop animation",
                              "volume / post-processing timeline",
                              "monitor Sub1 / Sub2 camera images and lives whose Monitor video is enabled",
                              "crowd skeletal motion",
                              "effect floor decals, flare shine (mesh particles), sweat on the idol, sub-emitters"],
    }
    write_json(args.out / "live.json", live, indent=1)
    report["seconds"] = round(time.time() - started, 1)
    report["directors"] = summary
    write_json(args.out / "build-report.json", report, indent=1)
    print(json.dumps({"camera": {k: camera_report[k] for k in ("cuts", "shots", "frames", "issues")},
                      "actors": [{k: a.get(k) for k in ("slot", "idol", "body_clip", "motion")} for a in live_actors],
                      "audio": audio, "stage": stage,
                      "equipment": {k: equipment_report.get(k) for k in ("fixtures", "tracks", "clips", "templateCurves", "rotateClips")},
                      "prefab": (prefab or {}).get("stats"),
                      "issues": report["issues"], "seconds": report["seconds"]},
                     ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
