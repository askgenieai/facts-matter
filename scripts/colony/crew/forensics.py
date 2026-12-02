"""Amy Sayre notarization scan — local comparison, not a courtroom finding.

No new vendor account. Compares extracted stamp images and notary-block
dates across packed PDFs. Public copy says 'indicators', not a verdict.
"""
from __future__ import annotations

import hashlib
import sys
from collections import defaultdict
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parents[1]
ROOT = SCRIPTS.parents[1]
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

from common import iso, load_colony_env, load_json, save_json  # noqa: E402
from crew.bus import (  # noqa: E402
    COLONY,
    clip,
    hash_id,
    load_dashboard,
    push_event,
    save_dashboard,
    save_private,
)

load_colony_env()

REPORT_PATH = ROOT / "content" / "carolcorp" / "forensics.json"
PUBLIC_COPY = COLONY / "forensics.json"
SAYRE_HINT = ("sayre",)
DATE_RE = __import__("re").compile(
    r"\b(?:0?[1-9]|1[0-2])[/\-](?:0?[1-9]|[12]\d|3[01])[/\-](?:20\d{2}|\d{2})\b|\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s+20\d{2}\b",
    __import__("re").I,
)


def _pdfs() -> list[Path]:
    roots = [
        ROOT / "files" / "carolcorp" / "icm",
        ROOT / "files" / "carolcorp" / "notary",
        ROOT / "files" / "carolcorp" / "assignments",
        ROOT / "files" / "carolcorp" / "case-exhibits",
        ROOT / "files" / "carolcorp" / "corrections",
    ]
    out = []
    for d in roots:
        if not d.exists():
            continue
        for p in sorted(d.glob("*.pdf")):
            out.append(p)
    return out


def _text(path: Path, pages: int = 6) -> str:
    try:
        from pypdf import PdfReader
    except ImportError:
        return ""
    try:
        reader = PdfReader(str(path))
        chunks = []
        for page in reader.pages[:pages]:
            chunks.append(page.extract_text() or "")
        return "\n".join(chunks)
    except Exception:  # noqa: BLE001
        return ""


def _ahash(data: bytes, size: int = 16) -> str:
    try:
        from PIL import Image
        import io

        im = Image.open(io.BytesIO(data)).convert("L").resize((size, size))
        pixels = list(im.getdata())
        avg = sum(pixels) / max(1, len(pixels))
        bits = "".join("1" if p > avg else "0" for p in pixels)
        return hashlib.sha256(bits.encode()).hexdigest()[:16]
    except Exception:  # noqa: BLE001
        return hashlib.sha256(data).hexdigest()[:16]


def _density(data: bytes) -> float | None:
    try:
        from PIL import Image
        import io

        im = Image.open(io.BytesIO(data)).convert("L")
        pixels = list(im.getdata())
        if not pixels:
            return None
        return round(sum(pixels) / len(pixels) / 255.0, 4)
    except Exception:  # noqa: BLE001
        return None


def _images(path: Path, cap: int = 12) -> list[dict]:
    try:
        from pypdf import PdfReader
    except ImportError:
        return []
    out = []
    try:
        reader = PdfReader(str(path))
    except Exception:  # noqa: BLE001
        return []
    n = 0
    for pi, page in enumerate(reader.pages[:8]):
        try:
            images = list(getattr(page, "images", []) or [])
        except Exception:  # noqa: BLE001
            images = []
        for img in images:
            data = getattr(img, "data", b"") or b""
            if len(data) < 400:
                continue
            n += 1
            if n > cap:
                return out
            out.append(
                {
                    "page": pi + 1,
                    "bytes": len(data),
                    "sha256": hashlib.sha256(data).hexdigest()[:16],
                    "ahash": _ahash(data),
                    "density": _density(data),
                }
            )
    return out


def scan() -> dict:
    docs = []
    for path in _pdfs():
        text = _text(path)
        low = text.lower()
        sayre = any(h in low for h in SAYRE_HINT) or "sayre" in path.name.lower()
        if not sayre and path.parent.name not in {"icm", "notary"}:
            continue
        dates = DATE_RE.findall(text)[:8]
        images = _images(path)
        docs.append(
            {
                "id": hash_id("forensic", path.name),
                "file": str(path.relative_to(ROOT)),
                "name": path.name,
                "sayre_text": bool(sayre),
                "dates": dates,
                "images": images,
                "chars": len(text),
            }
        )
    def _instrument_face(doc: dict) -> bool:
        n = (doc.get("name") or "").lower()
        p = (doc.get("file") or "").lower()
        if any(x in n for x in ("certificate_of_service", "adversary", "emergency_motion", "origination")):
            return False
        return bool(doc.get("sayre_text") or "sayre" in n or "/icm/" in p or "/notary/" in p)

    faces = [d for d in docs if _instrument_face(d)]
    # identical / near-identical stamp images across instrument faces only
    by_hash: dict[str, list[str]] = defaultdict(list)
    densities = []
    for doc in faces:
        for img in doc.get("images") or []:
            key = img.get("sha256") or img.get("ahash") or ""
            if key:
                by_hash[key].append(doc["name"])
            if img.get("density") is not None:
                densities.append((doc["name"], img["density"], img.get("page")))
    identical = []
    for h, names in by_hash.items():
        uniq = sorted(set(names))
        if len(uniq) >= 2:
            identical.append({"hash": h, "files": uniq, "count": len(uniq)})
    density_spread = 0.0
    if densities:
        vals = [d[1] for d in densities]
        density_spread = round(max(vals) - min(vals), 4)
    date_mismatch = []
    for doc in faces:
        ds = doc.get("dates") or []
        if len(set(ds)) >= 3:
            date_mismatch.append({"file": doc["name"], "dates": ds})
    indicators = []
    if identical:
        indicators.append(
            {
                "code": "identical_stamp_image",
                "severity": "major",
                "title": "Identical stamp image across different instruments",
                "detail": f"{len(identical)} image hash(es) appear on more than one PDF. That is an indicator of a reused stamp image.",
                "pairs": identical[:12],
            }
        )
    if density_spread >= 0.25:
        indicators.append(
            {
                "code": "ink_density_spread",
                "severity": "minor",
                "title": "Ink-density spread across extracted stamp images",
                "detail": f"Normalized brightness spread {density_spread}. Different scans and different ink both produce spread; this is an indicator, not a finding of forgery.",
            }
        )
    if date_mismatch:
        indicators.append(
            {
                "code": "date_inconsistency",
                "severity": "minor",
                "title": "Multiple dates on the same face",
                "detail": f"{len(date_mismatch)} PDF(s) print three or more distinct dates in the extracted text.",
                "files": date_mismatch[:8],
            }
        )
    sayre_docs = [d for d in docs if d.get("sayre_text")]
    report = {
        "updated": iso(),
        "title": "AI Analysis — Amy Sayre Notarization Anomalies",
        "kicker": "FORENSIC ANALYSIS — NOTARIZATION ANOMALIES",
        "method": "Local scan of packed assignment and notary PDFs. Image hashes and notary-block dates compared. No third-party account was created for this pass.",
        "disclaimer": "Indicators from scan comparison. Not a courtroom finding of forgery. Not legal advice.",
        "documents_scanned": len(docs),
        "instrument_faces": len(faces),
        "sayre_text_hits": len(sayre_docs),
        "images_extracted": sum(len(d.get("images") or []) for d in docs),
        "identical_groups": len(identical),
        "indicators": indicators,
        "files": [{"name": d["name"], "sayre_text": d["sayre_text"], "dates": d["dates"][:4], "images": len(d.get("images") or [])} for d in docs],
    }
    return report


def run(*, use_llm: bool = False) -> dict:
    REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    report = scan()
    save_json(REPORT_PATH, report)
    save_json(PUBLIC_COPY, report)
    save_private("forensics.json", {"documents": report["documents_scanned"], "indicators": len(report["indicators"])})
    dash = load_dashboard()
    dash.setdefault("upgrades", {})
    dash["upgrades"]["forensics"] = {
        "status": "LIVE",
        "documents": report["documents_scanned"],
        "indicators": len(report["indicators"]),
    }
    push_event(
        dash,
        "analyst",
        f"Notary scan {report['documents_scanned']} PDFs · {len(report['indicators'])} indicator group(s)",
        "scan",
    )
    save_dashboard(dash)
    return {
        "ok": True,
        "documents": report["documents_scanned"],
        "sayre_text_hits": report["sayre_text_hits"],
        "images": report["images_extracted"],
        "indicators": len(report["indicators"]),
        "identical_groups": report["identical_groups"],
    }
