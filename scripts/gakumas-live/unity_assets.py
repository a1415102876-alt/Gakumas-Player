"""Read Unity asset bundles with cross-file reference resolution.

Gakumas live bundles keep their TypeTrees, so every MonoBehaviour can be read with field
names. A bundle can hold several serialized files and reference objects in its dependency
bundles; AssetSet loads a set of bundles and resolves PPtrs across all of them.
"""

from __future__ import annotations

import warnings
from pathlib import Path
from typing import Iterable, Iterator

import UnityPy

warnings.filterwarnings("ignore")
# The game strips the engine version from its bundles; the TypeTrees are embedded,
# so any 2022.3+ version string is enough for UnityPy to parse them.
UnityPy.config.FALLBACK_UNITY_VERSION = "2022.3.21f1"

TRANSFORM_TYPES = ("Transform", "RectTransform")


class AssetSet:
    def __init__(self, bundle_paths: Iterable[Path]):
        self.files: dict[str, object] = {}  # serialized file name (lower) -> SerializedFile
        self.bundles: dict[str, object] = {}
        self._tree_cache: dict[tuple[int, int], dict] = {}
        self._script_cache: dict[tuple[int, int], str] = {}
        for path in bundle_paths:
            env = UnityPy.load(str(path))
            self.bundles[Path(path).name] = env
            for container in env.files.values():
                for name, serialized in getattr(container, "files", {}).items():
                    if hasattr(serialized, "objects"):
                        self.files[name.lower()] = serialized

    # ---- objects ---------------------------------------------------------------------
    def objects(self, bundle: str | None = None) -> Iterator:
        envs = [self.bundles[bundle]] if bundle else self.bundles.values()
        for env in envs:
            for container in env.files.values():
                for serialized in getattr(container, "files", {}).values():
                    if hasattr(serialized, "objects"):
                        yield from serialized.objects.values()

    def tree(self, obj) -> dict:
        key = (id(obj.assets_file), obj.path_id)
        cached = self._tree_cache.get(key)
        if cached is None:
            cached = obj.read_typetree()
            self._tree_cache[key] = cached
        return cached

    def resolve(self, pptr: dict | None, owner):
        """Follow a PPtr ({m_FileID, m_PathID}) found inside `owner`. None when null or unloaded."""
        if not isinstance(pptr, dict):
            return None
        file_id, path_id = pptr.get("m_FileID", 0), pptr.get("m_PathID", 0)
        if not path_id:
            return None
        serialized = owner.assets_file
        if file_id:
            externals = serialized.externals
            if file_id - 1 >= len(externals):
                return None
            serialized = self.files.get(Path(externals[file_id - 1].path).name.lower())
            if serialized is None:
                return None
        return serialized.objects.get(path_id)

    def script_name(self, obj) -> str:
        """'Namespace.Class' of a MonoBehaviour, '' otherwise."""
        if obj is None or obj.type.name != "MonoBehaviour":
            return ""
        key = (id(obj.assets_file), obj.path_id)
        if key not in self._script_cache:
            script = self.resolve(self.tree(obj).get("m_Script"), obj)
            if script is None:
                self._script_cache[key] = "?"
            else:
                t = self.tree(script)
                space = t.get("m_Namespace", "")
                self._script_cache[key] = f"{space}.{t.get('m_ClassName', '?')}" if space else t.get("m_ClassName", "?")
        return self._script_cache[key]

    def name(self, obj) -> str:
        return self.tree(obj).get("m_Name", "") if obj is not None else ""

    # ---- scene hierarchy ----------------------------------------------------------------
    def game_object(self, obj):
        if obj is None:
            return None
        if obj.type.name == "GameObject":
            return obj
        return self.resolve(self.tree(obj).get("m_GameObject"), obj)

    def components(self, game_object) -> list:
        out = []
        for entry in self.tree(game_object).get("m_Component", []):
            component = self.resolve(entry.get("component"), game_object)
            if component is not None:
                out.append(component)
        return out

    def component(self, game_object, type_name: str = "", script: str = ""):
        for component in self.components(game_object):
            if type_name and component.type.name == type_name:
                return component
            if script and self.script_name(component) == script:
                return component
        return None

    def transform(self, game_object):
        for component in self.components(game_object):
            if component.type.name in TRANSFORM_TYPES:
                return component
        return None

    def path(self, obj) -> str:
        """Hierarchy path 'Root/Child/Leaf' of a GameObject or component."""
        game_object = self.game_object(obj)
        transform = self.transform(game_object) if game_object is not None else None
        names = []
        while transform is not None:
            t = self.tree(transform)
            names.append(self.name(self.resolve(t.get("m_GameObject"), transform)))
            transform = self.resolve(t.get("m_Father"), transform)
        return "/".join(reversed(names))

    def parent_chain(self, obj) -> list[dict]:
        """Local transforms from the object up to the root: [{name, position, rotation, scale}]."""
        game_object = self.game_object(obj)
        transform = self.transform(game_object) if game_object is not None else None
        chain = []
        while transform is not None:
            t = self.tree(transform)
            chain.append({
                "name": self.name(self.resolve(t.get("m_GameObject"), transform)),
                "position": vec(t["m_LocalPosition"], "xyz"),
                "rotation": vec(t["m_LocalRotation"], "xyzw"),
                "scale": vec(t["m_LocalScale"], "xyz"),
            })
            transform = self.resolve(t.get("m_Father"), transform)
        return chain

    def describe(self, obj) -> dict | None:
        """Short identity used in exported JSON."""
        if obj is None:
            return None
        out = {"type": obj.type.name}
        if obj.type.name == "MonoBehaviour":
            out["script"] = self.script_name(obj)
        name = self.name(obj)
        if name:
            out["name"] = name
        game_object = self.game_object(obj)
        if game_object is not None:
            out["path"] = self.path(game_object)
        return out


def vec(value: dict, keys: str) -> list[float]:
    return [float(value[k]) for k in keys]
