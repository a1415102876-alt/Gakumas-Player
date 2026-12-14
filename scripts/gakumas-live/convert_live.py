"""One-step conversion of a Gakumas live into the web player's data.

    python -I scripts/gakumas-live/convert_live.py --live hski-001 [--costume Solo1]

Steps (each one is skipped when its output already exists, or with --skip-<step>):

1. bundles: the encrypted local manifest (octocacheevai) lists every bundle with its
   dependency ids. The live needs the closure of tln_live_<live> (music, actor layout, dance
   motion, crowd, monitor video, equipment parts, shader), the closure of its stage
   env_3d_live_<idol><number>-* (stage parts, auditorium, cubemaps), the idol's face model
   and the motion workbench's baseline clip. Bundles found in the local game cache are copied
   and deobfuscated; the rest are downloaded with GkmasObjectManager.
2. stage: the stage exporter (SillyTavern/tools/gakumas-scene-export). A Unity batch probe
   decodes lightmaps, sky and reflection probes, then export_scene.py writes scene.json /
   scene.glb / textures into output/gakumas-live/stages/<env>/.
3. motion: the motion workbench bakes the live's Humanoid dance clip in Unity
   (batch.py prepare + run-batch.ps1, smoke phase only). The bake uses the workbench's
   reconstructed Avatar (Kotone); other idols share the skeleton, so the local rotations
   carry over, but their proportions differ slightly.
4. build: build_live.py with everything above.

Game assets and converted data stay in output/gakumas-live/ on this machine only.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent
OUTPUT = REPO / "output" / "gakumas-live"
DEFAULTS = {
    "manifest": Path("G:/gkmas/gakumas/octo/pdb/400/705100/octocacheevai"),
    "cache": Path("G:/gkmas/gakumas/octo/v1/400"),
    "gom": Path("E:/gakumas-unpack-2026-09-06/GkmasObjectManager"),
    "scene_tool": Path("G:/SillyTavern/SillyTavern/tools/gakumas-scene-export"),
    "scene_unity": Path(r"C:\Program Files\Unity\Hub\Editor\2022.3.21f1-x86_64\Editor\Unity.exe"),
    "scene_project": Path(r"E:\gakumas-pmx-workflow\author-source\IDOL"),
    "workbench": Path("G:/SillyTavern/SillyTavern/tools/gakumas-motion-workbench"),
    "workbench_unity": Path(r"E:\UnityEditor 20223.21.f1\Unity 2022.3.21f1\Editor\Unity.exe"),
    "pmx": Path(r"E:\gakumas-pmx-workflow\output\fktn-casl-reference-matched\fktn-casl-reference-matched-vmd.pmx"),
}
BASELINE_BUNDLE = "mot_all_chr_fktn_idle-001_in"
UNITY_SIGNATURE = b"UnityFS"


def log(message: str) -> None:
    print(f"{time.strftime('%H:%M:%S')} {message}", flush=True)


# ---- manifest and bundles ---------------------------------------------------------------
class Manifest:
    def __init__(self, path: Path, gom: Path):
        sys.path.insert(0, str(gom))
        from GkmasObjectManager.const import GKMAS_OCTOCACHE_IV, GKMAS_OCTOCACHE_KEY
        from GkmasObjectManager.manifest.decrypt import AESCBCDecryptor
        from GkmasObjectManager.manifest.octodb_pb2 import pdbytes2dict
        from GkmasObjectManager.object.deobfuscate import GkmasAssetBundleDeobfuscator

        plain = AESCBCDecryptor(GKMAS_OCTOCACHE_KEY, GKMAS_OCTOCACHE_IV).process(path.read_bytes())
        self.raw = pdbytes2dict(plain[16:])  # first 16 bytes: md5
        self.rows = self.raw["assetBundleList"]
        self.by_id = {row["id"]: row for row in self.rows}
        self.by_name = {row["name"]: row for row in self.rows}
        self.deobfuscator = GkmasAssetBundleDeobfuscator
        self.path = path
        self.gom = gom

    def names(self, pattern: str) -> list[str]:
        regex = re.compile(pattern)
        return sorted(name for name in self.by_name if regex.search(name))

    def closure(self, roots) -> list[str]:
        seen, todo = set(), [self.by_name[name]["id"] for name in roots if name in self.by_name]
        while todo:
            bundle_id = todo.pop()
            if bundle_id in seen:
                continue
            seen.add(bundle_id)
            todo.extend(self.by_id[bundle_id].get("dependencies", []))
        return sorted(self.by_id[i]["name"] for i in seen)


def fetch_bundles(manifest: Manifest, names, bundles: Path, cache: Path, downloads: Path) -> dict:
    """Copy from the local game cache (deobfuscated) or download; named by asset name."""
    bundles.mkdir(parents=True, exist_ok=True)
    have, copied, missing = [], [], []
    for name in names:
        row = manifest.by_name[name]
        target = bundles / name
        if target.is_file():
            have.append(name)
            continue
        source = cache / str(row["id"] % 10) / f"A{row['id']}".encode().hex() / row["md5"]
        if source.is_file():
            raw = source.read_bytes()
            if len(raw) == row["size"] and hashlib.md5(raw).hexdigest() == row["md5"]:
                data = raw if raw.startswith(UNITY_SIGNATURE) else manifest.deobfuscator(name).process(raw)
                if data.startswith(UNITY_SIGNATURE):
                    target.write_bytes(data)
                    copied.append(name)
                    continue
        missing.append(name)
    downloaded = []
    if missing:
        from GkmasObjectManager.manifest.manifest import GkmasManifest

        log(f"downloading {len(missing)} bundles")
        downloads.mkdir(parents=True, exist_ok=True)
        GkmasManifest(manifest.raw, pc=True).download(*[f"{name}.unity3d" for name in missing], path=str(downloads))
        files = {item.name.removesuffix(".unity3d"): item for item in downloads.rglob("*.unity3d")}
        wavs = {item.name.removesuffix(".wav"): item for item in downloads.rglob("*.wav")}
        for name in missing:
            item = files.get(name)
            if item is None:
                # Some music rows are not UnityFS. GkmasObjectManager writes them out as wav.
                wav = wavs.get(name)
                if wav is not None and wav.read_bytes()[:4] == b"RIFF":
                    (bundles / name).write_bytes(wav.read_bytes())
                    downloaded.append(name)
                    continue
                raise RuntimeError(f"download did not produce {name}")
            data = item.read_bytes()
            if not data.startswith(UNITY_SIGNATURE):
                data = manifest.deobfuscator(name).process(data)
            if not data.startswith(UNITY_SIGNATURE):
                raise RuntimeError(f"{name} is not a UnityFS bundle after deobfuscation")
            (bundles / name).write_bytes(data)
            downloaded.append(name)
    return {"present": len(have), "fromCache": copied, "downloaded": downloaded}


def live_bundles(manifest: Manifest, live: str) -> dict:
    main = f"tln_live_{live}"
    if main not in manifest.by_name:
        raise SystemExit(f"{main} is not in the manifest")
    idol, number = live.split("-", 1)
    stages = manifest.names(rf"^env_3d_live_{re.escape(idol + number)}-")
    if not stages:
        raise SystemExit(f"no env_3d_live_{idol}{number}-* stage in the manifest")
    stage = stages[0]
    face = f"mdl_chr_{idol}-base-0000_face"
    names = set(manifest.closure([main])) | set(manifest.closure([stage]))
    if any(name.startswith("mot_live_chr_bdnc_") for name in names):
        names |= set(manifest.closure([n for n in ("mdl_chr_bdnc-cstm-0000_body", "mdl_chr_bdnc-cstm-0000_face") if n in manifest.by_name]))
    names |= {name for name in (face, BASELINE_BUNDLE) if name in manifest.by_name}
    return {"main": main, "idol": idol, "stage": stage, "stages": stages, "face": face, "names": sorted(names)}


# ---- stage ------------------------------------------------------------------------------
def export_stage(bundles: Path, stage: str, out_dir: Path, tool: Path, unity: Path, project: Path, texture_max: int) -> Path:
    if (out_dir / "scene.json").is_file() and (out_dir / "probe-report.json").is_file():
        log(f"stage {stage}: already exported")
        return out_dir
    sys.path.insert(0, str(HERE))
    from prefab_geometry import build_plan

    out_dir.mkdir(parents=True, exist_ok=True)
    plan = build_plan(bundles, stage)
    if plan["unresolvedCabs"]:
        log(f"stage {stage}: {len(plan['unresolvedCabs'])} CABs not found among the bundles (exported without them)")
    plan_path = out_dir.parent / f"{stage}.deps.json"
    plan_path.write_text(json.dumps(plan, ensure_ascii=False, indent=1), encoding="utf-8")
    report = out_dir / "probe-report.json"
    if not report.is_file() or not json.loads(report.read_text(encoding="utf-8")).get("succeeded"):
        # The probe scripts live in the scene exporter; copy them into its Unity project.
        sys.path.insert(0, str(tool))
        import export_remaining_scenes as scenes

        scenes.PROJECT = project
        scenes.copy_probe_scripts()
        queue = out_dir.parent / f"{stage}.queue.txt"
        queue.write_text(f"{plan_path.resolve()}\t{out_dir.resolve()}\n", encoding="utf-8")
        unity_log = out_dir.parent / f"{stage}.unity-probe.log"
        log(f"stage {stage}: Unity probe (log {unity_log})")
        result_file = Path(f"{queue}.result.txt")
        result_file.unlink(missing_ok=True)
        process = subprocess.Popen([str(unity), "-batchmode", "-force-vulkan", "-projectPath", str(project),
                                    "-executeMethod", "GakumasSceneExport.SceneBundleProbe.Run",
                                    "-gakumasSceneQueue", str(queue), "-logFile", str(unity_log)])
        # The probe notes "ok|fail<TAB>output" when the scene is done; the editor can then take
        # minutes to quit (it waits on Unity cloud timeouts), so stop it after a grace period.
        deadline, finished = time.time() + 60 * 60, None
        while process.poll() is None and time.time() < deadline:
            if finished is None and result_file.is_file() and result_file.read_text(encoding="utf-8").strip():
                finished = time.time()
            if finished is not None and time.time() - finished > 120:
                log("stage: probe finished, Unity still open after 2 min; stopping it")
                process.kill()
                break
            time.sleep(5)
        if process.poll() is None:
            process.kill()
        if not report.is_file() or not json.loads(report.read_text(encoding="utf-8")).get("succeeded"):
            raise RuntimeError(f"Unity probe failed for {stage} (exit {process.returncode}); see {unity_log}")
    log(f"stage {stage}: export_scene.py")
    subprocess.run([sys.executable, "export_scene.py", "--plan", str(plan_path.resolve()), "--output", str(out_dir.resolve()),
                    "--unity-report", str(report.resolve()), "--texture-max", str(texture_max)], cwd=tool, check=True)
    return out_dir


# ---- motion -----------------------------------------------------------------------------
def bake_motion(bundles: Path, live: str, out_dir: Path, workbench: Path, unity: Path, pmx: Path) -> Path:
    samples = out_dir / "samples"
    clips = sorted(path.name for path in bundles.glob(f"mot_live_chr_*_{live}_*_in"))
    wanted = [f"{name}_b" for name in clips]
    if wanted and all((samples / clip / "samples.json").is_file() for clip in wanted):
        log(f"motion: {len(wanted)} clips already baked")
        return out_dir
    if not clips:
        raise RuntimeError(f"no mot_live_chr_*_{live}_*_in bundle")
    if out_dir.exists():
        raise RuntimeError(f"{out_dir} exists but has no complete samples; remove it to bake again")
    log(f"motion: prepare {wanted}")
    subprocess.run([sys.executable, str(workbench / "batch.py"), "prepare", "--source", str(bundles), "--output", str(out_dir),
                    "--pmx", str(pmx), "--pattern", f"mot_live_chr_*_{live}_*_in", "--smoke", *wanted, f"{BASELINE_BUNDLE}_b"],
                   check=True)
    log("motion: Unity bake (smoke phase)")
    result = subprocess.run(["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(workbench / "run-batch.ps1"),
                             "-Manifest", str(out_dir / "smoke-manifest.json"), "-Unity", str(unity), "-Python", sys.executable])
    # run-batch.ps1 also converts the samples to VMD; the player only needs the samples.
    if not all((samples / clip / "samples.json").is_file() for clip in wanted):
        raise RuntimeError(f"motion bake failed (exit {result.returncode}); see {out_dir}")
    if result.returncode:
        log("motion: samples baked; the VMD conversion step reported errors (not used by the player)")
    return out_dir


# ---- main -------------------------------------------------------------------------------
def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--live", required=True, help="live id, e.g. hski-001")
    parser.add_argument("--costume", help="player costume key written to live.json (e.g. Solo1)")
    parser.add_argument("--out", type=Path, help="default output/gakumas-live/<live>")
    parser.add_argument("--bundles", type=Path, default=OUTPUT / "bundles")
    parser.add_argument("--texture-max", type=int, default=1024)
    for key, value in DEFAULTS.items():
        parser.add_argument(f"--{key.replace('_', '-')}", type=Path, default=value)
    for step in ("fetch", "stage", "motion", "build"):
        parser.add_argument(f"--skip-{step}", action="store_true")
    args = parser.parse_args()

    started = time.time()
    out = args.out or OUTPUT / args.live
    manifest = Manifest(args.manifest, args.gom)
    plan = live_bundles(manifest, args.live)
    log(f"{args.live}: stage {plan['stage']}, {len(plan['names'])} bundles")
    summary = {"live": args.live, "stage": plan["stage"], "bundles": plan["names"]}
    if not args.skip_fetch:
        summary["fetch"] = fetch_bundles(manifest, plan["names"], args.bundles, args.cache, OUTPUT / "downloaded")
        log(f"bundles: {len(summary['fetch']['fromCache'])} from cache, {len(summary['fetch']['downloaded'])} downloaded")
    stage_dir = OUTPUT / "stages" / plan["stage"]
    if not args.skip_stage:
        export_stage(args.bundles, plan["stage"], stage_dir, args.scene_tool, args.scene_unity, args.scene_project, args.texture_max)
    motion_dir = OUTPUT / f"motion-{args.live}"
    if not args.skip_motion:
        bake_motion(args.bundles, args.live, motion_dir, args.workbench, args.workbench_unity, args.pmx)
    if not args.skip_build:
        command = [sys.executable, str(HERE / "build_live.py"), "--bundles", str(args.bundles), "--live", args.live,
                   "--out", str(out), "--scene-export-tool", str(args.scene_tool), "--face-models", str(args.bundles)]
        if (motion_dir / "samples").is_dir():
            command += ["--motion-samples", str(motion_dir / "samples"), "--rest", str(motion_dir / "rest.json")]
        if (stage_dir / "scene.json").is_file():
            command += ["--stage-dir", str(stage_dir)]
        log("build_live.py")
        subprocess.run(command, check=True)
        if args.costume:
            live_path = out / "live.json"
            live = json.loads(live_path.read_text(encoding="utf-8"))
            live["costume"] = args.costume
            live_path.write_text(json.dumps(live, ensure_ascii=False, indent=1), encoding="utf-8")
    summary["seconds"] = round(time.time() - started, 1)
    (OUTPUT / f"convert-{args.live}.json").write_text(json.dumps(summary, ensure_ascii=False, indent=1), encoding="utf-8")
    log(f"done in {summary['seconds']} s -> {out}  (gakumas-live-player.html?data=./output/gakumas-live/{args.live}/)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
