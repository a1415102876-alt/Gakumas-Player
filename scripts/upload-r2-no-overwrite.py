"""Upload local folders to an R2 (S3-compatible) bucket without ever overwriting an existing object.

usage: python upload-r2-no-overwrite.py --endpoint <url> --bucket <name> [--profile r2-upload]
           [--workers 8] [--log upload.jsonl] [--dry-run] <local dir>=<key prefix> [...]

Credentials come from the AWS CLI profile (~/.aws/credentials); nothing secret is printed or logged.
Keys already in the bucket are skipped after a listing, and every PUT is conditional
(If-None-Match: *), so an object created meanwhile is not replaced either. Safe to rerun to resume.
Requires boto3.
"""

import argparse
import json
import mimetypes
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError

TYPES = {".glb": "model/gltf-binary", ".png": "image/png", ".json": "application/json", ".vmd": "application/octet-stream"}


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--endpoint", required=True)
    parser.add_argument("--bucket", required=True)
    parser.add_argument("--profile", default="r2-upload")
    parser.add_argument("--workers", type=int, default=8)
    parser.add_argument("--log", type=Path)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("pairs", nargs="+", help="<local dir>=<key prefix>")
    args = parser.parse_args()

    session = boto3.Session(profile_name=args.profile)
    s3 = session.client("s3", endpoint_url=args.endpoint, region_name="auto",
                        config=Config(retries={"max_attempts": 8, "mode": "adaptive"}, max_pool_connections=args.workers * 2))

    jobs, existing = [], set()
    for pair in args.pairs:
        local, _, prefix = pair.partition("=")
        root, prefix = Path(local), prefix.strip("/")
        if not root.is_dir() or not prefix:
            sys.exit(f"bad pair: {pair}")
        for page in s3.get_paginator("list_objects_v2").paginate(Bucket=args.bucket, Prefix=prefix + "/"):
            existing.update(item["Key"] for item in page.get("Contents", []))
        files = (p for p in root.rglob("*") if p.is_file() and not p.name.endswith(".tmp")
                 and not any(part.startswith(".") for part in p.relative_to(root).parts))  # skip backups such as .replaced-*/
        for path in sorted(files):
            jobs.append((path, f"{prefix}/{path.relative_to(root).as_posix()}"))

    todo = [(path, key) for path, key in jobs if key not in existing]
    total_bytes = sum(path.stat().st_size for path, _ in todo)
    print(f"{len(jobs)} local files, {len(jobs) - len(todo)} already in bucket (skipped), "
          f"{len(todo)} to upload ({total_bytes / 2**30:.2f} GiB)", flush=True)
    if args.dry_run or not todo:
        return 0

    lock = threading.Lock()
    log = args.log.open("a", encoding="utf-8") if args.log else None
    counts = {"uploaded": 0, "skipped": 0, "failed": 0, "bytes": 0}
    started = time.time()

    def put(path, key):
        content_type = TYPES.get(path.suffix.lower()) or mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        with path.open("rb") as body:
            try:
                s3.put_object(Bucket=args.bucket, Key=key, Body=body, ContentType=content_type, IfNoneMatch="*")
                return "uploaded", ""
            except ClientError as error:
                code = error.response.get("Error", {}).get("Code", "")
                status = error.response.get("ResponseMetadata", {}).get("HTTPStatusCode")
                if status == 412 or code in ("PreconditionFailed", "ConditionalRequestConflict"):
                    return "skipped", "exists"
                return "failed", f"{code or status}"
            except Exception as error:  # network errors after retries
                return "failed", type(error).__name__

    with ThreadPoolExecutor(args.workers) as pool:
        futures = {pool.submit(put, path, key): (path, key) for path, key in todo}
        for index, future in enumerate(as_completed(futures), 1):
            path, key = futures[future]
            result, detail = future.result()
            with lock:
                counts[result] += 1
                if result == "uploaded":
                    counts["bytes"] += path.stat().st_size
                if log:
                    log.write(json.dumps({"key": key, "result": result, "detail": detail}) + "\n")
                    log.flush()
                if result == "failed" or index % 200 == 0 or index == len(todo):
                    rate = counts["bytes"] / max(time.time() - started, 1) / 2**20
                    print(f"[{index}/{len(todo)}] uploaded {counts['uploaded']}, skipped {counts['skipped']}, "
                          f"failed {counts['failed']}, {counts['bytes'] / 2**30:.2f} GiB at {rate:.1f} MiB/s"
                          + (f"  FAILED {key}: {detail}" if result == "failed" else ""), flush=True)
    print(f"done: {json.dumps(counts)}", flush=True)
    return 1 if counts["failed"] else 0


if __name__ == "__main__":
    sys.exit(main())
