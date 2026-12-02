"""Export position and look-at bindings referenced by an existing particle dump."""

import argparse
import json
import re
from pathlib import Path

import yaml


POSITION = "c8962d704562b89e1cabac5ef41de8e2"
LOOK_AT = "87cfb8e4abf27d18f73b74690360d61c"
HEADER = re.compile(r"^--- !u!(\d+) &(-?\d+).*?$", re.M)
GAME_OBJECT = re.compile(r"^  m_GameObject: \{fileID: (-?\d+)\}", re.M)
FATHER = re.compile(r"^  m_Father: \{fileID: (-?\d+)\}", re.M)


def export(scene, particles):
    headers = list(HEADER.finditer(scene))
    transforms = {}
    game_objects = {}
    scripts = []
    for index, header in enumerate(headers):
        kind, file_id = map(int, header.groups())
        end = headers[index + 1].start() if index + 1 < len(headers) else len(scene)
        body = scene[header.end():end]
        if kind == 4:
            game_object = int(GAME_OBJECT.search(body)[1])
            game_objects[file_id] = game_object
            transforms[game_object] = int(FATHER.search(body)[1])
        elif kind == 114 and (POSITION in body or LOOK_AT in body):
            scripts.append(body)

    ancestors = set()
    for particle in particles:
        game_object = particle["go"]
        while game_object and game_object not in ancestors:
            ancestors.add(game_object)
            game_object = game_objects.get(transforms.get(game_object))

    bindings = {"position": [], "lookAt": []}
    loader = getattr(yaml, "CSafeLoader", yaml.SafeLoader)
    for script in scripts:
        game_object = int(GAME_OBJECT.search(script)[1])
        if game_object not in ancestors:
            continue
        component = yaml.load(script, Loader=loader)["MonoBehaviour"]
        settings = component["constraintSettings"]
        if not component.get("m_Enabled") or not settings.get("isActive"):
            continue
        targets = [
            {"go": game_objects[target["target"]["fileID"]], "weight": target["weight"]}
            for target in settings["targets"]
            if target["target"]["fileID"] in game_objects
        ]
        if targets:
            kind = "position" if component["m_Script"]["guid"] == POSITION else "lookAt"
            bindings[kind].append({
                "go": game_object, "targets": targets, "weight": settings["weight"],
                "axes": [settings[f"constrain{axis}"] for axis in "XYZ"],
                "offset": [settings["offset"][axis] for axis in "xyz"],
            })
    return bindings


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("scene", type=Path)
    parser.add_argument("particle_dump", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    result = export(args.scene.read_text(encoding="utf-8"), json.loads(args.particle_dump.read_text(encoding="utf-8")))
    args.output.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(f'{len(result["position"])} position bindings, {len(result["lookAt"])} look-at bindings')
