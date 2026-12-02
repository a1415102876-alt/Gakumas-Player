"""Export paired GLB and bundle-derived secondary-motion candidates for a local outfit archive."""

import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import struct
import subprocess
import sys
from functools import lru_cache


def read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(path.suffix + ".tmp")
    temp.write_text(json.dumps(value, indent=2, ensure_ascii=False, allow_nan=False) + "\n", encoding="utf-8")
    temp.replace(path)


@lru_cache(maxsize=None)
def digest(path):
    with path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def bundle_dependencies(args):
    index_path = args.output / "bundle-dependencies.json"
    if index_path.is_file():
        return read(index_path)

    import warnings
    import UnityPy
    from UnityPy.files import SerializedFile

    UnityPy.config.FALLBACK_UNITY_VERSION = "2022.3.21f1"
    paths = {*args.assets.glob("mdl_chr_*_face"), *args.assets.glob("mdl_chr_*_hair"), args.assets / "actor-shader"}
    index = {}
    with warnings.catch_warnings():
        warnings.filterwarnings("ignore", message="No valid Unity version found")
        for path in sorted(paths):
            bundle = UnityPy.load(str(path))
            index[path.name] = {
                asset.name.lower(): [ref.path.rsplit("/", 1)[-1].lower() for ref in asset.externals]
                for file in bundle.files.values()
                for asset in file.files.values()
                if isinstance(asset, SerializedFile)
            }
    write(index_path, index)
    return index


def jobs(args):
    known = {row["variant"]: row for row in read(args.previous / "summary.json")}
    bundle_index = bundle_dependencies(args)
    by_cab = {cab.lower(): name for name, files in bundle_index.items() for cab in files}
    selected = set(args.only.split(",")) if args.only else set()
    unseen = selected.copy()
    for body in sorted(args.assets.glob("mdl_chr_*_body")):
        name = body.name.removeprefix("mdl_chr_").removesuffix("_body")
        if selected and name not in selected:
            continue
        unseen.discard(name)
        idol = name.split("-", 1)[0]
        row = known.get(name, {})
        item = {"name": name, "idol": idol, "body": str(body), "shader": str(args.assets / "actor-shader")}
        for part in ("hair", "face"):
            variant = args.assets / f"mdl_chr_{name}_{part}"
            base = args.assets / f"mdl_chr_{idol}-base-0000_{part}"
            item[part] = str(args.assets / row[part]) if row.get(part) else str(variant if variant.is_file() else base)
        own_bundles = {Path(item[k]).name for k in ("body", "hair", "face", "shader")}
        loaded = set(own_bundles)
        dependencies = []

        def visit(name):
            for file, references in bundle_index.get(name, {}).items():
                if file == "error":
                    raise ValueError(f"{name}: could not index bundle dependencies: {references}")
                for cab in references:
                    dependency = by_cab.get(cab.lower())
                    if dependency and dependency not in loaded:
                        loaded.add(dependency)
                        visit(dependency)
                        dependencies.append(str(args.assets / dependency))

        for part in ("hair", "face"):
            visit(Path(item[part]).name)
        item["dependencies"] = dependencies
        item["glb"] = str(args.output / "models" / name / f"{name}.glb")
        for part in ("body", "face", "hair", "shader"):
            if not Path(item[part]).is_file():
                raise FileNotFoundError(f"{name}: missing {part}: {item[part]}")
        yield item
    if unseen:
        raise ValueError(f"Unknown outfit keys: {', '.join(sorted(unseen))}")


def configure_unity(args, items):
    source = (args.tools.parent / "gakumas-pmx-workflow/BatchPmxExport.cs").read_text(encoding="utf-8-sig")
    runner = """
    [Serializable]
    private class Batch { public Config[] jobs; }

    public static void RunOutfits()
    {
        var path = Environment.GetEnvironmentVariable("GAKUMAS_OUTFIT_JOBS");
        var batch = JsonUtility.FromJson<Batch>(File.ReadAllText(path));
        bool texturesOnly = Environment.GetEnvironmentVariable("GAKUMAS_OUTFIT_PHASE") == "textures";
        int errors = 0;
        foreach (var config in batch.jobs)
        {
            var textureDirectory = Path.Combine(Path.GetDirectoryName(config.glb), "Texture2D");
            bool exportModel = !texturesOnly && !File.Exists(config.glb);
            bool exportTextures = !Directory.Exists(textureDirectory);
            if (!exportModel && !exportTextures) continue;
            try
            {
                ExportConfiguredModel(config, exportModel, exportTextures);
            }
            catch (Exception error)
            {
                errors++;
                Debug.LogError("OUTFIT_EXPORT_ERROR " + config.glb + " " + error);
            }
            finally
            {
                foreach (var root in UnityEngine.SceneManagement.SceneManager.GetActiveScene().GetRootGameObjects())
                    Object.DestroyImmediate(root);
                AssetBundle.UnloadAllAssetBundles(true);
                EditorUtility.UnloadUnusedAssetsImmediate();
            }
        }
        Debug.Log("OUTFIT_BATCH_DONE errors=" + errors);
        EditorApplication.Exit(errors == 0 ? 0 : 1);
    }

    private static void ExportOutfitTextures(GameObject model, string modelDirectory)
    {
        var staging = Path.Combine(modelDirectory, "texture-export-" + Guid.NewGuid().ToString("N"));
        var textures = TextureExporter.ExportAllTexture(staging, model, RenderTextureReadWrite.sRGB);
        if (textures.Length == 0) throw new InvalidOperationException("No outfit textures were exported.");
        Directory.Move(Path.Combine(staging, "Texture2D"), Path.Combine(modelDirectory, "Texture2D"));
        Directory.Delete(staging);
        Debug.Log("OUTFIT_TEXTURE_OUTPUT " + textures.Length + " " + modelDirectory);
    }

    private static void ExportConfiguredModel(Config config, bool exportModel, bool exportTextures)
    {
"""
    start = source.index("    public static void Run()")
    body_start = source.index("            var shaderBundle =", start)
    body_end = source.index("            EditorApplication.Exit(0);", body_start)
    remainder = source.index("    private static GameObject LoadPrefab", body_end)
    body = source[body_start:body_end]
    body = body.replace("if (!string.IsNullOrEmpty(config.glb))", "if (exportModel)")
    attach = "            AttachHair(hair, connectBone);"
    body = body.replace(attach, attach + """
            if (exportTextures) ExportOutfitTextures(body, Path.GetDirectoryName(config.glb));
""", 1)
    body = body.replace("HskiGlbExporter.Export(body, config.glb);", """
                var partial = Path.Combine(Path.GetDirectoryName(config.glb), "export-in-progress.glb");
                HskiGlbExporter.Export(body, partial);
                File.Move(partial, config.glb);""")
    target = args.project / "Assets/Scripts/BatchPmxExport.cs"
    target.write_text(source[:start] + runner + body + "    }\n\n" + source[remainder:], encoding="utf-8")
    jobs_path = args.output / ("jobs.json" if not args.only else "jobs-selected.json")
    write(jobs_path, {"jobs": items})
    return jobs_path


def native_inputs(args, item):
    name, idol = item["name"], item["idol"]
    target = args.output / "native" / name
    kinds = ("dynamic", "static", "chain")
    paths = {kind: target / f"{idol}-native-{kind}-geometry.json" for kind in kinds}
    expected = {part: digest(Path(item[part])) for part in ("body", "hair", "face")}
    for folder in (target, args.previous / name):
        if args.fresh_native:
            break
        previous = {key: folder / path.name for key, path in paths.items()}
        if all(path.is_file() for path in previous.values()) and all(
            {part: value["sha256"].lower() for part, value in read(path)["bundles"].items()} == expected
            for path in previous.values()
        ):
            if folder != target:
                for key, path in previous.items():
                    write(paths[key], read(path))
            return paths
    cmd = [sys.executable, str(args.tools / "derive_native_geometry.py"), "--idol", idol]
    for part in ("body", "hair", "face"):
        cmd.extend((f"--{part}", item[part]))
    subprocess.run(cmd + ["--output-dir", str(target)], check=True, capture_output=True)
    return paths


def gltf_document(path):
    with path.open("rb") as handle:
        magic, version, total, size, kind = struct.unpack("<5I", handle.read(20))
        if magic != 0x46546C67 or version != 2 or kind != 0x4E4F534A or total != path.stat().st_size:
            raise ValueError(f"Invalid GLB: {path}")
        return json.loads(handle.read(size))


def build_profile(args, item, natives, prepare, build_variant_profile):
    name, idol = item["name"], item["idol"]
    glb = Path(item["glb"])
    doc = gltf_document(glb)
    nodes = doc["nodes"]
    names = {node["name"] for node in nodes if "name" in node}
    if not doc.get("skins") or not doc.get("meshes") or not any(mesh.get("weights") for mesh in doc["meshes"]):
        raise ValueError("Missing skins, meshes, or morphs")
    folder = args.output / "inputs" / name
    report = prepare.extract_bundles(Path(item["body"]), Path(item["hair"]))
    report["unsupportedComponents"] = prepare.unsupported_components(item, report)
    paths = {"report": folder / "authored.json", "rest": folder / "glb-rest.json", "pmx": folder / "glb-bones.json"}
    write(paths["report"], report)
    write(paths["rest"], {"space": "UnityGLTF local meters", "nodes": nodes})
    # The GLB profile builder uses this input for a bone-name membership check.
    write(paths["pmx"], {"source": str(glb), "bones": [{"name": n} for n in sorted(names)]})
    paths.update({f"native_{k}": v for k, v in natives.items()})
    profile = build_variant_profile(item, paths, native_mode="all")
    profile["source"].pop("pmx", None)
    profile["source"].update(capture=None, face=item["face"], glbBones=str(paths["pmx"]))
    profile["adaptationStatus"] = "variant-bundle-derived-native"
    profile["adaptationScope"].update(nativeStatic="bundle-derived", nativeChain="bundle-derived-named-child")
    coverage = profile["nativeCaptureCoverage"]
    profile["nativeSource"] = "derive_native_geometry.py"
    if profile.get("nativeChainGeometry"):
        profile["nativeChainGeometry"]["status"] = "bundle-derived-named-child-bindings"
    profile["chains"] = []
    if not profile["nativeChainGeometryApplied"]:
        try:
            profile["chains"] = prepare.glb_authored_chains(report, nodes, profile["springs"])
        except ValueError as error:
            coverage["authoredChainError"] = str(error)
    profile["counts"]["ActorSwingChain"] = len(profile["chains"])
    profile.update(skirtDriverBasis="gltf-unity", skirtDriverSettingsConverted=False)
    unsupported = [c for c in report["unsupportedComponents"] if c["enabled"]]
    profile["unsupportedDrivers"] = sorted({c["className"] for c in unsupported})
    profile["unsupportedComponents"] = [{k: c.get(k) for k in ("bone", "className", "part", "enabled")} for c in unsupported]
    profile_path = args.output / "profiles" / f"{name}.json"
    write(profile_path, profile)
    return {
        "modelKey": name, "idolId": idol, "outfitId": name.split("-", 1)[1],
        "glb": str(glb), "glbSha256": digest(glb), "profileId": name, "profile": str(profile_path),
        "profileSha256": digest(profile_path), "source": {k: item[k] for k in ("body", "face", "hair", "shader", "dependencies")},
        "boneSignature": hashlib.sha256("\n".join(sorted(names)).encode()).hexdigest(),
        "springs": len(profile["springs"]), "colliders": len(profile["colliders"]),
        "nativeChainLinks": profile["nativeChainGeometryApplied"],
        "rejectedChain": len(coverage["rejectedNativeChainRecords"]),
        "unresolvedAuthored": report.get("unresolvedBones", []),
        "missingBones": sorted({r["bone"] for k in ("springs", "colliders", "drivers") for r in profile[k]} - names),
        "unsupportedDrivers": profile["unsupportedDrivers"],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for option in ("assets", "previous", "tools", "output", "project", "unity"):
        parser.add_argument(f"--{option}", type=Path, required=True)
    parser.add_argument("--only", default="")
    parser.add_argument("--fresh-native", action="store_true", help="Rerun derive_native_geometry.py even when bundle hashes match")
    parser.add_argument("--phase", choices=("models", "profiles", "textures"), required=True)
    args = parser.parse_args()
    for key, value in vars(args).items():
        if isinstance(value, Path):
            setattr(args, key, value.resolve())
    items = list(jobs(args))
    if args.phase in ("models", "textures"):
        jobs_path = configure_unity(args, items)
        env = {**os.environ, "GAKUMAS_OUTFIT_JOBS": str(jobs_path), "GAKUMAS_OUTFIT_PHASE": args.phase}
        if not env.get("ALLUSERSPROFILE") and env.get("ProgramData"):
            env["ALLUSERSPROFILE"] = env["ProgramData"]
        result = subprocess.run([
            str(args.unity), "-batchmode", "-quit", "-projectPath", str(args.project),
            "-executeMethod", "BatchPmxExport.RunOutfits", "-logFile",
            str(args.output / ("unity-export.log" if args.phase == "models" else "unity-textures.log")),
        ], env=env, creationflags=subprocess.CREATE_NO_WINDOW)
        return result.returncode

    sys.path.insert(0, str(args.tools))
    script = args.tools.parent / "gakumas-pmx-workflow/prepare-solo1-secondary.py"
    spec = importlib.util.spec_from_file_location("prepare_solo1", script)
    prepare = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(prepare)
    manifest_path = args.output / "manifest-candidate.json"
    previous = read(manifest_path) if args.only and manifest_path.is_file() else {}
    models = {row["modelKey"]: row for row in previous.get("models", [])}
    errors = {row["modelKey"]: row for row in previous.get("errors", [])}
    failed = False
    for item in items:
        name = item["name"]
        try:
            natives = native_inputs(args, item)
            model = build_profile(args, item, natives, prepare, prepare.build_variant_profile)
            models[name] = model
            errors.pop(name, None)
            print(f"{name}: {model['springs']} springs, {model['colliders']} colliders, {model['nativeChainLinks']} links", flush=True)
        except Exception as error:
            failed = True
            models.pop(name, None)
            errors[name] = {"modelKey": name, "error": str(error)}
            print(f"{name}: {error}", flush=True)
        write(manifest_path, {
            "version": 1,
            "models": [models[key] for key in sorted(models)],
            "errors": [errors[key] for key in sorted(errors)],
        })
    return failed


if __name__ == "__main__":
    sys.exit(main())
