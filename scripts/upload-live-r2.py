"""Sync playback-necessary Gakumas Live folders to Cloudflare R2 (S3-compatible).

Uploads only runtime-needed files from each playable `<song>/` folder (folders containing
`live.json`), skipping report/temp/raw-wav files. Existing R2 objects with matching size
(and matching MD5 ETag for JSON files) are skipped, so reruns resume cleanly and updated
`live.json` / `lights.json` / `.m4a` files replace stale copies.

Usage:
  python scripts/upload-live-r2.py --dry-run
  python scripts/upload-live-r2.py --workers 12
"""

import argparse
import hashlib
import json
import mimetypes
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import boto3
from boto3.s3.transfer import TransferConfig
from botocore.config import Config

DEFAULT_ENDPOINT = "https://3b8121f92099336587cf87837240c3be.r2.cloudflarestorage.com"
DEFAULT_BUCKET = "gakuen"
DEFAULT_PREFIX = "gakumas-live"
DEFAULT_ROOT = Path(__file__).resolve().parent.parent / "output" / "gakumas-live"

CONTENT_TYPES = {
    ".glb": "model/gltf-binary",
    ".bin": "application/octet-stream",
    ".json": "application/json; charset=utf-8",
    ".m4a": "audio/mp4",
    ".mp4": "video/mp4",
    ".png": "image/png",
    ".webp": "image/webp",
    ".jpg": "image/jpeg",
    ".exr": "image/x-exr",
}

SKIP_NAMES = {"build-report.json", "probe-report.json"}
SKIP_SUFFIXES = {".wav", ".tmp", ".bak", ".log"}


def md5_hex(path: Path) -> str:
    h = hashlib.md5()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def collect_playback_files(root: Path, prefix: str, include_jackets: bool = True) -> list[tuple[Path, str]]:
    jobs: list[tuple[Path, str]] = []
    live_dirs = sorted(d for d in root.iterdir() if d.is_dir() and (d / "live.json").exists())
    for d in live_dirs:
        for p in sorted(d.rglob("*")):
            if not p.is_file():
                continue
            rel_parts = p.relative_to(d).parts
            if any(part.startswith(".") for part in rel_parts):
                continue
            if p.name.lower() in SKIP_NAMES or p.suffix.lower() in SKIP_SUFFIXES:
                continue
            key = f"{prefix}/{d.name}/{p.relative_to(d).as_posix()}"
            jobs.append((p, key))
    if include_jackets and (root / "jackets").is_dir():
        for p in sorted((root / "jackets").rglob("*")):
            if p.is_file() and not p.name.startswith("."):
                key = f"{prefix}/jackets/{p.relative_to(root / 'jackets').as_posix()}"
                jobs.append((p, key))
    return jobs


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--endpoint", default=DEFAULT_ENDPOINT)
    parser.add_argument("--bucket", default=DEFAULT_BUCKET)
    parser.add_argument("--prefix", default=DEFAULT_PREFIX)
    parser.add_argument("--root", type=Path, default=DEFAULT_ROOT)
    parser.add_argument("--profile", default="r2-upload")
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    session = boto3.Session(profile_name=args.profile)
    s3 = session.client(
        "s3",
        endpoint_url=args.endpoint,
        region_name="auto",
        config=Config(
            retries={"max_attempts": 10, "mode": "standard"},
            connect_timeout=30,
            read_timeout=180,
            max_pool_connections=max(24, args.workers * 4),
            request_checksum_calculation="when_required",
            response_checksum_validation="when_required",
        ),
    )
    # Strip Expect: 100-continue; local HTTP proxies stall for 30s and drop PUT >= 1 MiB otherwise.
    def _strip_expect(request, **_kwargs):
        if "Expect" in request.headers:
            del request.headers["Expect"]
    s3.meta.events.register("before-send.s3.*", _strip_expect)
    transfer_cfg = TransferConfig(
        multipart_threshold=16 * 1024 * 1024,
        multipart_chunksize=8 * 1024 * 1024,
        max_concurrency=2,
        use_threads=True,
    )

    prefix = args.prefix.strip("/")
    print(f"Listing existing objects in s3://{args.bucket}/{prefix}/ ...", flush=True)
    existing: dict[str, tuple[int, str]] = {}
    for page in s3.get_paginator("list_objects_v2").paginate(Bucket=args.bucket, Prefix=prefix + "/"):
        for item in page.get("Contents", []):
            existing[item["Key"]] = (int(item["Size"]), str(item.get("ETag", "")).strip('"'))

    jobs = collect_playback_files(args.root, prefix)
    todo: list[tuple[Path, str]] = []
    skipped = 0
    for path, key in jobs:
        sz = path.stat().st_size
        remote = existing.get(key)
        if remote is not None and remote[0] == sz:
            # For JSON files (like live.json / lights.json / camera.json), also verify MD5 ETag
            if path.suffix.lower() == ".json" and "-" not in remote[1]:
                if md5_hex(path) == remote[1]:
                    skipped += 1
                    continue
            else:
                skipped += 1
                continue
        todo.append((path, key))

    total_bytes = sum(p.stat().st_size for p, _ in todo)
    print(
        f"Total playback files: {len(jobs)}, unchanged on R2 (skipped): {skipped}, "
        f"to upload: {len(todo)} ({total_bytes / 2**30:.2f} GiB)",
        flush=True,
    )
    if args.dry_run or not todo:
        return 0

    lock = threading.Lock()
    counts = {"uploaded": 0, "failed": 0, "bytes": 0}
    started = time.time()

    def put(path: Path, key: str):
        ext = path.suffix.lower()
        ctype = CONTENT_TYPES.get(ext) or mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        cache_ctrl = "public, max-age=3600" if ext == ".json" else "public, max-age=31536000"
        last_err = ""
        for attempt in range(1, 5):
            try:
                s3.upload_file(
                    str(path),
                    args.bucket,
                    key,
                    ExtraArgs={"ContentType": ctype, "CacheControl": cache_ctrl},
                    Config=transfer_cfg,
                )
                return True, ""
            except Exception as err:
                last_err = f"{type(err).__name__}: {err}"
                if attempt < 4:
                    time.sleep(2.0 * attempt)
        return False, last_err

    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = {pool.submit(put, path, key): (path, key) for path, key in todo}
        for idx, fut in enumerate(as_completed(futures), 1):
            path, key = futures[fut]
            ok, err = fut.result()
            with lock:
                if ok:
                    counts["uploaded"] += 1
                    counts["bytes"] += path.stat().st_size
                else:
                    counts["failed"] += 1
                if not ok or idx % 50 == 0 or idx == len(todo):
                    elapsed = max(time.time() - started, 0.1)
                    rate = counts["bytes"] / elapsed / 2**20
                    msg = (
                        f"[{idx}/{len(todo)}] uploaded={counts['uploaded']} failed={counts['failed']} "
                        f"{counts['bytes'] / 2**30:.2f}/{total_bytes / 2**30:.2f} GiB ({rate:.1f} MiB/s)"
                    )
                    if not ok:
                        msg += f"  FAILED {key}: {err}"
                    print(msg, flush=True)

    print(f"DONE: {json.dumps(counts)}", flush=True)
    return 1 if counts["failed"] else 0


if __name__ == "__main__":
    sys.exit(main())
