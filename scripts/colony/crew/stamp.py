"""OpenTimestamps (whole-file) and page-level stamps.

Proof files live in WAR_ROOM. Public manifest is sha256 + status only.
Guard Dog calls stamp_new() when a new archive appears.
"""
from __future__ import annotations

import hashlib
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parents[1]
ROOT = SCRIPTS.parents[1]
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

from common import iso, load_colony_env, load_json, save_json  # noqa: E402
from crew.bus import (  # noqa: E402
    DATA_COLONY,
    PRIVATE_CREW,
    clip,
    load_dashboard,
    push_event,
    save_dashboard,
    save_private,
    save_public,
)

load_colony_env()

COLONY = ROOT / "content" / "colony"
MANIFEST_PATH = COLONY / "ots-manifest.json"
STAMP_ROOT = Path.home() / "WAR_ROOM" / "FACTS_MATTER_SECURITY" / "colony" / "stamps"
PAGE_ROOT = STAMP_ROOT / "pages"
EXTS = {".pdf", ".png", ".jpg", ".jpeg", ".webp", ".html", ".json", ".csv", ".txt", ".tif", ".tiff"}
SKIP_DIR = {"county", ".git", "node_modules", "__pycache__", ".venv-py312", "stamps"}
PRIORITY = (
    COLONY / "defects_master.json",
    ROOT / "content" / "entities.json",
    ROOT / "content" / "patterns.json",
    ROOT / "content" / "wall.json",
    ROOT / "files" / "carolcorp" / "notary",
    ROOT / "files" / "carolcorp" / "scheme",
    ROOT / "files" / "carolcorp" / "case-exhibits",
    ROOT / "files" / "carolcorp" / "icm",
    ROOT / "files" / "carolcorp" / "assignments",
    ROOT / "files" / "carolcorp" / "corrections",
    ROOT / "content" / "intelligence",
    PRIVATE_CREW / "shots",
)
THEN_DIRS = (ROOT / "files" / "carolcorp",)
COUNTY_DIR = ROOT / "files" / "carolcorp" / "county"
KEY_PAGE_DIRS = (
    ROOT / "files" / "carolcorp" / "case-exhibits",
    ROOT / "files" / "carolcorp" / "assignments",
    ROOT / "files" / "carolcorp" / "icm",
    ROOT / "files" / "carolcorp" / "notary",
    COLONY / "defects_master.json",
)


def ots_bin() -> str:
    env = (os.environ.get("OTS_BIN") or "").strip()
    if env:
        return env
    cand = ROOT / ".venv-py312" / "bin" / "ots"
    if cand.exists():
        return str(cand)
    return shutil.which("ots") or "ots"


def sha256_file(path: Path, limit: int | None = None) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        n = 0
        while True:
            chunk = fh.read(1024 * 1024)
            if not chunk:
                break
            h.update(chunk)
            n += len(chunk)
            if limit and n >= limit:
                break
    return h.hexdigest()


def rel_key(path: Path) -> str:
    try:
        return str(path.resolve().relative_to(ROOT))
    except ValueError:
        return str(path)


def proof_path(path: Path) -> Path:
    return STAMP_ROOT / (rel_key(path) + ".ots")


def empty_manifest() -> dict:
    return {"updated": iso(), "stamped": 0, "pending": 0, "confirmed": 0, "failed": 0, "items": []}


def load_manifest() -> dict:
    data = load_json(MANIFEST_PATH, empty_manifest())
    return data if isinstance(data, dict) else empty_manifest()


def save_manifest(data: dict) -> None:
    data["updated"] = iso()
    data["stamped"] = len(data.get("items") or [])
    data["pending"] = sum(1 for r in data.get("items") or [] if r.get("status") == "pending")
    data["confirmed"] = sum(1 for r in data.get("items") or [] if r.get("status") == "confirmed")
    data["failed"] = sum(1 for r in data.get("items") or [] if r.get("status") == "failed")
    save_public(MANIFEST_PATH, data)


def walk_dir(path: Path, *, include_county: bool = False) -> list[Path]:
    if path.is_file():
        return [path] if path.suffix.lower() in EXTS or path.suffix.lower() == ".json" else []
    if not path.is_dir():
        return []
    out = []
    for p in path.rglob("*"):
        if not p.is_file():
            continue
        if p.suffix.lower() == ".ots":
            continue
        if p.suffix.lower() not in EXTS:
            continue
        parts = set(p.parts)
        if not include_county and "county" in parts:
            continue
        if parts & SKIP_DIR and "county" in parts and not include_county:
            continue
        out.append(p)
    return out


def inventory(*, include_county: bool = False, then_rest: bool = True) -> list[Path]:
    seen: set[str] = set()
    out: list[Path] = []
    for item in PRIORITY:
        for p in walk_dir(item, include_county=False):
            k = str(p.resolve())
            if k in seen:
                continue
            seen.add(k)
            out.append(p)
    if then_rest:
        for d in THEN_DIRS:
            for p in walk_dir(d, include_county=include_county):
                k = str(p.resolve())
                if k in seen:
                    continue
                seen.add(k)
                out.append(p)
    if include_county and COUNTY_DIR.exists():
        for p in walk_dir(COUNTY_DIR, include_county=True):
            k = str(p.resolve())
            if k in seen:
                continue
            seen.add(k)
            out.append(p)
    return out


def _stamp_one(path: Path, digest: str) -> dict:
    dest = proof_path(path)
    dest.parent.mkdir(parents=True, exist_ok=True)
    os.chmod(STAMP_ROOT, 0o700)
    sidecar = path.parent / (path.name + ".ots")
    if dest.exists() and dest.stat().st_size > 0:
        return {"path": rel_key(path), "sha256": digest, "status": "pending", "ots": "private", "note": "already stamped"}
    cmd = [ots_bin(), "stamp", str(path)]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=90)
    except (OSError, subprocess.TimeoutExpired) as exc:
        return {"path": rel_key(path), "sha256": digest, "status": "failed", "error": type(exc).__name__}
    if sidecar.exists():
        shutil.move(str(sidecar), str(dest))
        bak = path.parent / (path.name + ".ots.bak")
        if bak.exists():
            bak.unlink()
        return {"path": rel_key(path), "sha256": digest, "status": "pending", "ots": "private", "note": (proc.stdout or "")[:120]}
    err = (proc.stderr or proc.stdout or f"exit {proc.returncode}")[:240]
    return {"path": rel_key(path), "sha256": digest, "status": "failed", "error": err}


def stamp_paths(paths: list[Path], *, batch: int = 24) -> dict:
    """Stamp files. ots merkle-batches when possible; falls back per file."""
    man = load_manifest()
    by_path = {str(r.get("path") or ""): r for r in man.get("items") or []}
    stamped = 0
    failed = 0
    skipped = 0
    events = []
    pending = [p for p in paths if p.is_file() and p.stat().st_size > 0]
    i = 0
    while i < len(pending):
        chunk = pending[i : i + batch]
        i += batch
        need = []
        for p in chunk:
            key = rel_key(p)
            digest = sha256_file(p)
            prev = by_path.get(key) or {}
            if prev.get("sha256") == digest and prev.get("status") in {"pending", "confirmed"} and proof_path(p).exists():
                skipped += 1
                continue
            need.append((p, digest))
        if not need:
            continue
        files = [p for p, _ in need]
        sidecars = [p.parent / (p.name + ".ots") for p in files]
        cmd = [ots_bin(), "stamp", *[str(p) for p in files]]
        try:
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=min(300, 20 + 12 * len(files)))
            ok = proc.returncode == 0
        except (OSError, subprocess.TimeoutExpired) as exc:
            ok = False
            proc = None
            err = type(exc).__name__
        else:
            err = (proc.stderr or "")[:240]
        for p, digest in need:
            dest = proof_path(p)
            dest.parent.mkdir(parents=True, exist_ok=True)
            sidecar = p.parent / (p.name + ".ots")
            row = {"path": rel_key(p), "sha256": digest, "bytes": p.stat().st_size, "at": iso()}
            if sidecar.exists():
                shutil.move(str(sidecar), str(dest))
                bak = p.parent / (p.name + ".ots.bak")
                if bak.exists():
                    bak.unlink()
                row["status"] = "pending"
                row["ots"] = "private"
                stamped += 1
            else:
                row["status"] = "failed"
                row["error"] = err or "no .ots written"
                failed += 1
            by_path[row["path"]] = row
            events.append(row)
    man["items"] = list(by_path.values())
    save_manifest(man)
    save_private(
        "ots-manifest.json",
        {"stamped": stamped, "failed": failed, "skipped": skipped, "total": len(man["items"])},
    )
    return {
        "ok": failed == 0,
        "stamped": stamped,
        "failed": failed,
        "skipped": skipped,
        "total": len(man["items"]),
        "pending": man["pending"],
        "confirmed": man["confirmed"],
        "events": events[-20:],
    }


def stamp_new(*, since_hours: int = 48, limit: int = 40) -> dict:
    """Stamp recently modified non-county evidence. Guard Dog hook."""
    cutoff = None
    try:
        import time

        cutoff = time.time() - since_hours * 3600
    except Exception:  # noqa: BLE001
        cutoff = None
    fresh = []
    for p in inventory(include_county=False, then_rest=True):
        try:
            if cutoff and p.stat().st_mtime < cutoff:
                continue
        except OSError:
            continue
        fresh.append(p)
        if len(fresh) >= limit:
            break
    if not fresh:
        return {"ok": True, "stamped": 0, "note": "no new files"}
    return stamp_paths(fresh)


def stamp_priority() -> dict:
    paths = []
    for item in PRIORITY:
        paths.extend(walk_dir(item, include_county=False))
    return stamp_paths(paths)


def stamp_rest(*, include_county: bool = False) -> dict:
    return stamp_paths(inventory(include_county=include_county, then_rest=True))


def upgrade_proofs(limit: int = 40) -> dict:
    man = load_manifest()
    upgraded = 0
    confirmed = 0
    n = 0
    for row in man.get("items") or []:
        if row.get("status") != "pending":
            continue
        ots = Path(str(row.get("ots") or proof_path(ROOT / row.get("path", ""))))
        if not ots.exists():
            ots = proof_path(ROOT / (row.get("path") or ""))
        if not ots.exists():
            continue
        n += 1
        if n > limit:
            break
        try:
            proc = subprocess.run([ots_bin(), "upgrade", str(ots)], capture_output=True, text=True, timeout=60)
        except (OSError, subprocess.TimeoutExpired):
            continue
        upgraded += 1
        blob = (proc.stdout or "") + (proc.stderr or "")
        if "Success" in blob or "Bitcoin block" in blob or proc.returncode == 0 and "Pending" not in blob:
            row["status"] = "confirmed"
            confirmed += 1
        row["upgrade_at"] = iso()
        row["upgrade_note"] = clip(blob, 160)
    save_manifest(man)
    return {"ok": True, "upgraded": upgraded, "confirmed": confirmed}


def page_stamp_pdf(path: Path, max_pages: int = 40) -> dict | None:
    """Hash each PDF page (text + embedded image bytes) and OTS the page ledger."""
    try:
        from pypdf import PdfReader
    except ImportError:
        return None
    try:
        reader = PdfReader(str(path))
    except Exception as exc:  # noqa: BLE001
        return {"path": rel_key(path), "status": "failed", "error": type(exc).__name__}
    pages = []
    for i, page in enumerate(reader.pages[:max_pages]):
        try:
            text = page.extract_text() or ""
        except Exception:  # noqa: BLE001
            text = ""
        img_n = 0
        img_hash = []
        try:
            for img in getattr(page, "images", []) or []:
                img_n += 1
                data = getattr(img, "data", b"") or b""
                if data:
                    img_hash.append(hashlib.sha256(data).hexdigest()[:16])
        except Exception:  # noqa: BLE001
            pass
        blob = f"page={i+1}\n{text}\nimages={','.join(img_hash)}"
        pages.append(
            {
                "page": i + 1,
                "sha256": hashlib.sha256(blob.encode("utf-8", "replace")).hexdigest(),
                "chars": len(text),
                "images": img_n,
            }
        )
    dest_dir = PAGE_ROOT / rel_key(path)
    dest_dir.parent.mkdir(parents=True, exist_ok=True)
    os.chmod(STAMP_ROOT, 0o700)
    ledger = dest_dir.with_suffix(".pages.json")
    ledger.parent.mkdir(parents=True, exist_ok=True)
    payload = {"path": rel_key(path), "file_sha256": sha256_file(path), "pages": pages, "at": iso(), "generator": "colony-page-stamp"}
    ledger.write_text(json.dumps(payload, indent=2))
    row = _stamp_one(ledger, sha256_file(ledger))
    row["pages"] = len(pages)
    row["kind"] = "page-ledger"
    return row


def stamp_pages(paths: list[Path] | None = None, *, limit: int = 80) -> dict:
    if paths is None:
        paths = []
        for item in KEY_PAGE_DIRS:
            paths.extend(walk_dir(item, include_county=False))
        paths = [p for p in paths if p.suffix.lower() == ".pdf" or p.name == "defects_master.json"]
    stamped = 0
    failed = 0
    items = []
    for p in paths[:limit]:
        if p.suffix.lower() == ".json":
            row = _stamp_one(p, sha256_file(p))
        elif p.suffix.lower() == ".pdf":
            row = page_stamp_pdf(p)
        else:
            continue
        if not row:
            continue
        items.append(row)
        if row.get("status") == "failed":
            failed += 1
        else:
            stamped += 1
    save_private("page-stamps.json", {"stamped": stamped, "failed": failed, "items": items[-80:]})
    return {"ok": failed == 0, "stamped": stamped, "failed": failed, "count": len(items)}


def run(*, mode: str = "priority", include_county: bool = False, pages: bool = False, use_llm: bool = False) -> dict:
    if mode == "new":
        result = stamp_new()
    elif mode == "all":
        result = stamp_rest(include_county=include_county)
    elif mode == "upgrade":
        result = upgrade_proofs()
    elif mode == "pages":
        result = stamp_pages()
    else:
        result = stamp_priority()
    if pages and mode != "pages":
        result["pages"] = stamp_pages()
    dash = load_dashboard()
    dash.setdefault("upgrades", {})
    dash["upgrades"]["stamp"] = {
        "status": "LIVE",
        "stamped": result.get("stamped") or result.get("total") or 0,
        "pending": result.get("pending") or load_manifest().get("pending") or 0,
    }
    push_event(dash, "guard", f"Evidence stamps {result.get('stamped', 0)} new / {load_manifest().get('stamped', 0)} total", "scan")
    save_dashboard(dash)
    result["ok"] = True
    return result
