"""Write index.json for an outfit export batch: model list with in-game names for viewer.html.

usage: python write-outfit-index.py <batch dir>
Names come from <batch>/master/Costume.yaml and Character.yaml (game master data).
"""

import json
import sys
from pathlib import Path

import yaml

batch = Path(sys.argv[1])
costumes = {row["id"]: row for row in yaml.safe_load((batch / "master/Costume.yaml").read_text(encoding="utf-8"))}
characters = {row["id"]: row for row in yaml.safe_load((batch / "master/Character.yaml").read_text(encoding="utf-8"))}
manifest_path = batch / "manifest-candidate.json"
manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.is_file() else {"models": [], "errors": []}
profiles = {row["modelKey"]: row for row in manifest["models"]}
errors = {row["modelKey"]: row["error"] for row in manifest.get("errors", [])}

models = []
for folder in sorted((batch / "models").iterdir()):
    key = folder.name
    glb = folder / f"{key}.glb"
    if not glb.is_file():
        continue
    chara = key.split("-", 1)[0]
    costume = costumes.get(key, {})
    person = characters.get(chara, {})
    profile = profiles.get(key)
    models.append({
        "key": key,
        "character": chara,
        "characterName": f"{person.get('lastName', '')}{person.get('firstName', '')}" or chara,
        "name": costume.get("name", ""),
        "description": costume.get("description", ""),
        "glb": f"models/{key}/{key}.glb",
        "glbBytes": glb.stat().st_size,
        "textures": len(list((folder / "Texture2D").glob("*.png"))) if (folder / "Texture2D").is_dir() else 0,
        "profile": f"profiles/{key}.json" if profile else None,
        "springs": profile and profile["springs"],
        "colliders": profile and profile["colliders"],
        "chainLinks": profile and profile["nativeChainLinks"],
        "profileError": errors.get(key),
    })

(batch / "index.json").write_text(json.dumps({"models": models}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print(f"{len(models)} models, {sum(1 for m in models if m['profile'])} with profiles, "
      f"{sum(1 for m in models if m['name'])} named -> {batch / 'index.json'}")
