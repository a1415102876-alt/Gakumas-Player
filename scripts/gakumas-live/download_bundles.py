"""Download named bundles with GkmasObjectManager, using the manifest from the local game cache.

    python -I scripts/gakumas-live/download_bundles.py <octocacheevai> <out dir> <name>.unity3d [...]

GkmasObjectManager's own loader fails on the PC cache manifest (it is AES-encrypted), so this
decrypts it first: AES-CBC with the octocache key/IV, then a 16-byte MD5 prefix, then the
protobuf database. Names need the .unity3d suffix; GkmasObjectManager deobfuscates the
bundles and writes them under nested folders, so copy them into the bundles folder by
asset name (no suffix) afterwards. Set GKMAS_OBJECT_MANAGER if it is not at the default path.
"""
import os
import sys
from pathlib import Path

GOM = Path(os.environ.get("GKMAS_OBJECT_MANAGER", "E:/gakumas-unpack-2026-09-06/GkmasObjectManager"))
sys.path.insert(0, str(GOM))
from GkmasObjectManager.const import GKMAS_OCTOCACHE_IV, GKMAS_OCTOCACHE_KEY  # noqa: E402
from GkmasObjectManager.manifest.decrypt import AESCBCDecryptor  # noqa: E402
from GkmasObjectManager.manifest.manifest import GkmasManifest  # noqa: E402
from GkmasObjectManager.manifest.octodb_pb2 import pdbytes2dict  # noqa: E402

if len(sys.argv) < 4:
    sys.exit(__doc__)
plain = AESCBCDecryptor(GKMAS_OCTOCACHE_KEY, GKMAS_OCTOCACHE_IV).process(Path(sys.argv[1]).read_bytes())
manifest = GkmasManifest(pdbytes2dict(plain[16:]), pc=True)
out = Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
print("manifest", manifest.version)
manifest.download(*sys.argv[3:], path=str(out))
for item in sorted(out.rglob("*")):
    if item.is_file():
        print(item.relative_to(out), item.stat().st_size)
