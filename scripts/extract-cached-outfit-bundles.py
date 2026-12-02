"""Copy character model bundles out of the local game cache, deobfuscated and named by asset name.

The PC client keeps every downloaded bundle at
    <cache>/<id % 10>/<hex("A" + id)>/<md5>
where id/md5 come from the encrypted local manifest (octo/pdb/400/<rev>/octocacheevai).
The output directory has the same layout as E:/gakumas-unpack-2026-09-06/asset_bundle
(one file per bundle, named without the .unity3d suffix), so export-secondary-outfits.py
can use it directly as --assets.
"""

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

UNITY_SIGNATURE = b"UnityFS"


def load_manifest(gom_root, octocache):
    sys.path.insert(0, str(gom_root))
    from GkmasObjectManager.const import GKMAS_OCTOCACHE_IV, GKMAS_OCTOCACHE_KEY
    from GkmasObjectManager.manifest.decrypt import AESCBCDecryptor
    from GkmasObjectManager.manifest.octodb_pb2 import pdbytes2dict
    from GkmasObjectManager.object.deobfuscate import GkmasAssetBundleDeobfuscator

    plain = AESCBCDecryptor(GKMAS_OCTOCACHE_KEY, GKMAS_OCTOCACHE_IV).process(octocache.read_bytes())
    return pdbytes2dict(plain[16:]), GkmasAssetBundleDeobfuscator  # first 16 bytes are an md5


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--manifest", type=Path, required=True, help="octo/pdb/400/<rev>/octocacheevai")
    parser.add_argument("--cache", type=Path, required=True, help="octo/v1/400")
    parser.add_argument("--gom", type=Path, required=True, help="GkmasObjectManager checkout")
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--pattern", default=r"^(mdl_chr_.+_(body|hair|face)|actor-shader)$")
    parser.add_argument("--report", type=Path)
    args = parser.parse_args()

    manifest, deobfuscator = load_manifest(args.gom, args.manifest)
    bundles = manifest["assetBundleList"]
    by_id = {row["id"]: row for row in bundles}
    selected = {row["id"] for row in bundles if re.search(args.pattern, row["name"])}
    pending = list(selected)
    while pending:  # pull in every bundle a selected bundle depends on
        for dependency in by_id[pending.pop()].get("dependencies", []):
            if dependency not in selected:
                selected.add(dependency)
                pending.append(dependency)

    args.output.mkdir(parents=True, exist_ok=True)
    rows, missing, bad = [], [], []
    for bundle_id in sorted(selected, key=lambda i: by_id[i]["name"]):
        row = by_id[bundle_id]
        source = args.cache / str(bundle_id % 10) / f"A{bundle_id}".encode().hex() / row["md5"]
        if not source.is_file():
            missing.append(row["name"])
            continue
        raw = source.read_bytes()
        if len(raw) != row["size"] or hashlib.md5(raw).hexdigest() != row["md5"]:
            bad.append({"name": row["name"], "reason": "size/md5 differs from manifest"})
            continue
        data = raw if raw.startswith(UNITY_SIGNATURE) else deobfuscator(row["name"]).process(raw)
        if not data.startswith(UNITY_SIGNATURE):
            bad.append({"name": row["name"], "reason": "not a UnityFS bundle after deobfuscation"})
            continue
        target = args.output / row["name"]
        if not target.is_file() or target.stat().st_size != len(data) or target.read_bytes() != data:
            temp = target.with_name(target.name + ".tmp")
            temp.write_bytes(data)
            temp.replace(target)
        rows.append({"name": row["name"], "id": bundle_id, "md5": row["md5"], "size": len(data),
                     "sha256": hashlib.sha256(data).hexdigest(), "dependencies": row.get("dependencies", [])})

    report = {"manifestRevision": manifest.get("revision"), "manifest": str(args.manifest), "cache": str(args.cache),
              "bundles": rows, "missing": missing, "invalid": bad}
    report_path = args.report or args.output.parent / "bundle-extract.json"
    report_path.write_text(json.dumps(report, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"extracted {len(rows)} bundles, missing {len(missing)}, invalid {len(bad)} -> {args.output}")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
