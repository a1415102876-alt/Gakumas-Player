"""Register an outfit export batch's bundle-derived profiles in the Stage secondary-motion manifest.

usage: python register-outfit-profiles.py <batch dir> <stage dir> [--dry-run]

Entries are matched by GLB SHA-256 (matchGlbHash), the same way as the existing
secondary-motion-profiles/bundle-derived/ entries. Existing entries are never changed:
- a GLB hash already registered as bundle-derived keeps its entry; if its profile differs in
  anything other than provenance paths (the game updated the bundle's spring data), it is
  reported, and with --update-changed the profile file is replaced by the batch's (the old
  file is kept under bundle-derived/.replaced-<date>/) and profileSha256 is updated;
- a GLB hash owned by a hand-made profile is skipped, so hand tuning keeps priority;
- a key whose profile file name is already taken (same outfit, rebuilt GLB) gets
  <key>.<first 8 of glbSha256>.json.
The manifest is backed up next to itself before it is rewritten.
"""

import argparse
import hashlib
import json
import shutil
import sys
from datetime import date
from pathlib import Path


def flatten(value, path=""):
    if isinstance(value, dict):
        for key, child in value.items():
            yield from flatten(child, f"{path}/{key}")
    elif isinstance(value, list):
        for index, child in enumerate(value):
            yield from flatten(child, f"{path}[{index}]")
    else:
        yield path, value


def content_differences(a, b):
    """Paths that differ between two profiles, ignoring provenance (source file locations)."""
    fa, fb = dict(flatten(a)), dict(flatten(b))
    return sorted(p for p in fa.keys() | fb.keys()
                  if fa.get(p) != fb.get(p) and not p.startswith("/source/") and "ource" not in p.rsplit("/", 1)[-1])


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("batch", type=Path)
    parser.add_argument("stage", type=Path)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--update-changed", action="store_true",
                        help="replace registered profiles whose content differs from the batch")
    args = parser.parse_args()

    manifest_path = args.stage / "secondary-motion-manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    candidate = json.loads((args.batch / "manifest-candidate.json").read_text(encoding="utf-8"))
    profile_dir = args.stage / "secondary-motion-profiles" / "bundle-derived"

    by_hash = {row["glbSha256"].lower(): row for row in manifest["models"] if row.get("glbSha256")}
    added, already, hand_made, changed = [], [], [], []
    for row in candidate["models"]:
        key, glb_hash = row["modelKey"], row["glbSha256"].lower()
        batch_profile = Path(row["profile"])
        existing = by_hash.get(glb_hash)
        if existing and existing.get("matchGlbHash"):
            already.append(key)
            old = json.loads((args.stage / existing["profile"]).read_text(encoding="utf-8"))
            diff = content_differences(old, json.loads(batch_profile.read_text(encoding="utf-8")))
            if diff:
                old_sha = hashlib.sha256((args.stage / existing["profile"]).read_bytes()).hexdigest()
                if old_sha != existing.get("profileSha256", "").lower():
                    sys.exit(f"{key}: {existing['profile']} was edited after registration; not touching it")
                changed.append({"modelKey": key, "differs": diff[:10], "entry": existing, "source": batch_profile})
            continue
        if existing:
            hand_made.append({"modelKey": key, "registeredAs": existing["modelKey"]})
            continue

        name = f"{key}.json"
        if (profile_dir / name).exists() or any(r.get("profile", "").endswith(f"/bundle-derived/{name}") for r in manifest["models"]):
            name = f"{key}.{glb_hash[:8]}.json"
        data = batch_profile.read_bytes()
        profile_sha = hashlib.sha256(data).hexdigest()
        if profile_sha != row["profileSha256"].lower():
            sys.exit(f"{key}: profile changed since manifest-candidate.json was written")
        if json.loads(data).get("profileId") != row["profileId"]:
            sys.exit(f"{key}: profileId in the profile does not match the manifest candidate")
        glb = Path(row["glb"])
        entry = {
            "modelKey": key,
            "profileId": row["profileId"],
            "idolId": row["idolId"],
            "glbSha256": glb_hash,
            "profile": f"secondary-motion-profiles/bundle-derived/{name}",
            "matchGlbHash": True,
            "outfitId": row["outfitId"],
            "glbSize": glb.stat().st_size,
            "boneSignature": row["boneSignature"],
            "profileSha256": profile_sha,
            "source": {part: Path(path).name for part, path in row["source"].items() if part != "dependencies"},
        }
        manifest["models"].append(entry)
        by_hash[glb_hash] = entry
        added.append((entry, batch_profile, profile_dir / name))

    print(f"add {len(added)}, already registered {len(already)}, skipped for hand-made profiles {len(hand_made)}")
    renamed = [e["profile"] for e, _, _ in added if not e["profile"].endswith(f"/{e['modelKey']}.json")]
    if renamed:
        print("rebuilt GLBs registered under a hash-suffixed name:", *renamed, sep="\n  ")
    for row in hand_made:
        print(f"  skipped {row['modelKey']}: GLB already used by hand-made profile {row['registeredAs']}")
    for row in changed:
        print(f"  note {row['modelKey']}: registered profile differs from batch at {row['differs']}")
    updates = changed if args.update_changed else []
    if args.dry_run or not (added or updates):
        return 0

    backup = manifest_path.with_name(f"secondary-motion-manifest.pre-full-outfits-{date.today():%Y%m%d}.json")
    if not backup.exists():
        shutil.copy2(manifest_path, backup)
    profile_dir.mkdir(parents=True, exist_ok=True)
    for _, source, target in added:
        if target.exists():
            sys.exit(f"refusing to overwrite {target}")
        shutil.copyfile(source, target)
    replaced = profile_dir / f".replaced-{date.today():%Y%m%d}"
    for row in updates:
        target = args.stage / row["entry"]["profile"]
        replaced.mkdir(exist_ok=True)
        if not (replaced / target.name).exists():
            shutil.copy2(target, replaced / target.name)
        data = row["source"].read_bytes()
        temp = target.with_name(target.name + ".tmp")
        temp.write_bytes(data)
        temp.replace(target)
        row["entry"]["profileSha256"] = hashlib.sha256(data).hexdigest()
        print(f"  updated {target.name} (old copy in {replaced.name}/)")
    temp = manifest_path.with_name(manifest_path.name + ".tmp")
    temp.write_text(json.dumps(manifest, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    temp.replace(manifest_path)
    print(f"wrote {manifest_path} ({len(manifest['models'])} models), backup {backup.name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
