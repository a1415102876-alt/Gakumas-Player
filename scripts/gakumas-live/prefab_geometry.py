"""Export the renderable parts of the live prefab (rig, speakers, cranes, crowd props) to GLB.

The live timeline bundle (tln_live_<live>) is an ordinary prefab bundle, so the stage exporter
in SillyTavern/tools/gakumas-scene-export can export it like a scene: every MeshRenderer with
its world matrix and hierarchy path (extras.unity.path). The player re-parents the moving-head
parts under their pan/tilt joints by those paths.
"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import UnityPy

SKIP_PREFIXES = ("sud_", "crw_mot", "mot_")


def build_plan(bundles: Path, root: str) -> dict:
    """Resolve the CAB dependencies of `root` among the bundles in `bundles`."""
    cab_owner, externals = {}, {}
    for path in sorted(bundles.iterdir()):
        if not path.is_file() or path.name.startswith(SKIP_PREFIXES):
            continue
        env = UnityPy.load(str(path))
        refs = set()
        for container in env.files.values():
            for name, serialized in getattr(container, "files", {}).items():
                if name.lower().startswith("cab-"):
                    cab_owner[name.lower().split(".")[0]] = path.name
                for external in getattr(serialized, "externals", []) or []:
                    target = getattr(external, "path", "").split("/")[-1].lower().split(".")[0]
                    if target.startswith("cab-"):
                        refs.add(target)
        externals[path.name] = refs
    need, todo, missing = [], [root], set()
    while todo:
        name = todo.pop()
        if name in need:
            continue
        need.append(name)
        for cab in externals.get(name, ()):
            owner = cab_owner.get(cab)
            if owner:
                todo.append(owner)
            else:
                missing.add(cab)
    return {"root": root, "bundles": need, "missingCabs": {},
            "load": [{"name": n, "path": str((bundles / n).resolve()), "obfuscated": False} for n in need],
            "unresolvedCabs": sorted(missing)}


def export_prefab(bundles: Path, root: str, out_dir: Path, tool_dir: Path, texture_max: int = 1024) -> dict:
    out_dir.mkdir(parents=True, exist_ok=True)
    plan = build_plan(bundles, root)
    plan_path = out_dir / f"{root}.deps.json"
    plan_path.write_text(json.dumps(plan, indent=1), encoding="utf-8")
    command = [sys.executable, "export_scene.py", "--plan", str(plan_path.resolve()), "--output", str(out_dir.resolve()),
               "--unity-report", str((out_dir / "no-unity-report.json").resolve()), "--texture-max", str(texture_max)]
    result = subprocess.run(command, cwd=tool_dir, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if result.returncode != 0:
        raise RuntimeError(f"export_scene.py failed:\n{result.stdout[-2000:]}\n{result.stderr[-2000:]}")
    plan_path.unlink(missing_ok=True)
    sidecar = json.loads((out_dir / "scene.json").read_text(encoding="utf-8"))
    return {"glb": "scene.glb", "stats": sidecar.get("stats", {}), "bundles": plan["bundles"], "unresolvedCabs": plan["unresolvedCabs"]}
