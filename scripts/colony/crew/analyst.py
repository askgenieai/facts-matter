"""Analyst — flag defects on hunter documents and packed patterns. Does not send mail."""
from __future__ import annotations

import os
import re
import sys
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parents[1]
ROOT = SCRIPTS.parents[1]
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

from common import iso, load_colony_env, load_json  # noqa: E402
from crew.bus import (  # noqa: E402
    DEFECTS_PATH,
    NEW_TARGETS_PATH,
    PRIVATE_CREW,
    RECEIPTS_DIR,
    clip,
    empty_defects,
    hash_id,
    load_book,
    load_crew_state,
    load_dashboard,
    merge_items,
    push_event,
    save_dashboard,
    save_private,
    save_public,
)
from crew.llm import summarize  # noqa: E402

load_colony_env()

PATTERNS_PATH = ROOT / "content" / "patterns.json"
INSTRUMENT_RE = re.compile(r"\b(20\d{2}[-/]\d{4,9}|20\d{10,12})\b")

RULES = (
    ("double_assignment", "critical", re.compile(r"double[- ]assign|assigned.{0,40}(funds*)?(again|twice)|same.{0,20}deed.{0,20}two", re.I)),
    ("void_instrument", "critical", re.compile(r"\bvoid\b|cancelled assignment|cancellation of.{0,20}assignment", re.I)),
    ("sayre_notarization", "major", re.compile(r"\bsayre\b", re.I)),
    ("correction_agreement", "major", re.compile(r"correction agreement|corrective assignment|correction of", re.I)),
    ("backdated", "major", re.compile(r"back[- ]?dat|nunc pro tunc|effective as of.{0,20}20\d{2}", re.I)),
    ("blank_fields", "minor", re.compile(r"blank (assignee|assignor|date)|left blank|not completed", re.I)),
    ("wrong_instrument", "major", re.compile(r"wrong instrument|incorrect instrument|instrument number.{0,20}(error|wrong)", re.I)),
    ("name_swap", "major", re.compile(r"name[- ]swap|different name.{0,30}(legal|lot)", re.I)),
    ("triple_stack", "critical", re.compile(r"triple[- ]stack|three recorded layers", re.I)),
)


def pdf_text(path: Path, limit: int = 4000) -> str:
    try:
        from pypdf import PdfReader
    except ImportError:
        return ""
    try:
        reader = PdfReader(str(path))
        chunks = []
        for page in reader.pages[:8]:
            chunks.append(page.extract_text() or "")
        return "\n".join(chunks)[:limit]
    except Exception:  # noqa: BLE001
        return ""


def flags_in(text: str) -> list[dict]:
    blob = text or ""
    hits = []
    for code, severity, rx in RULES:
        if rx.search(blob):
            hits.append({"code": code, "severity": severity})
    return hits


def pair_corrections(items: list[dict]) -> None:
    by_num: dict[str, list[dict]] = {}
    for row in items:
        num = str(row.get("instrument") or "").strip()
        if num:
            by_num.setdefault(num, []).append(row)
    for row in items:
        codes = {f.get("code") for f in (row.get("flags") or [])}
        if "correction_agreement" not in codes and "void_instrument" not in codes:
            continue
        num = str(row.get("instrument") or "")
        # Pair by shared legal/entity when the instrument number differs.
        entity = (row.get("entity") or "").lower()
        for other in items:
            if other is row:
                continue
            if entity and entity == (other.get("entity") or "").lower():
                if other.get("instrument") and other.get("instrument") != num:
                    row["paired_with"] = other.get("instrument")
                    break


def receipt_draft(row: dict) -> str:
    flags = ", ".join(f.get("code") or "" for f in (row.get("flags") or []))
    return (
        f"SUBJECT: Receipt — {row.get('severity')} title defect — {row.get('instrument') or row.get('id')}\n\n"
        f"Public records flag: {flags or 'pattern match'}.\n"
        f"County/source: {row.get('source') or ''} {row.get('county') or ''}.\n"
        f"Instrument: {row.get('instrument') or 'n/a'}.\n"
        f"Open: https://factsmatterproject.org/\n\n"
        "This is a public-records receipt from Facts Matter / B&N Digital Holdings Trust. "
        "It is not legal advice. It was generated and not sent.\n"
        "Unsubscribe: https://factsmatterproject.org/unsubscribe/\n"
    )


def write_receipts(rows: list[dict]) -> int:
    n = 0
    try:
        RECEIPTS_DIR.mkdir(parents=True, exist_ok=True)
        os.chmod(PRIVATE_CREW, 0o700)
    except OSError:
        return 0
    for row in rows:
        if row.get("severity") not in {"critical", "major"}:
            continue
        path = RECEIPTS_DIR / f"{row.get('id')}.txt"
        try:
            path.write_text(receipt_draft(row))
            n += 1
        except OSError:
            continue
    return n


def from_patterns() -> list[dict]:
    data = load_json(PATTERNS_PATH, {})
    out = []
    for key, block in (data or {}).items():
        if not isinstance(block, dict):
            continue
        title = block.get("title") or key
        lede = block.get("lede") or ""
        blob = f"{title} {lede}"
        flags = flags_in(blob) or (
            [{"code": "double_assignment", "severity": "critical"}]
            if "double" in key
            else [{"code": "triple_stack", "severity": "critical"}]
            if "triple" in key
            else [{"code": "name_swap", "severity": "major"}]
        )
        severity = "critical" if any(f["severity"] == "critical" for f in flags) else flags[0]["severity"]
        for group in block.get("groups") or []:
            for item in group.get("items") or []:
                number = str(item.get("number") or "")
                out.append(
                    {
                        "id": hash_id("pattern", key, number),
                        "source": "packed_pattern",
                        "entity": "CarolCorp",
                        "instrument": number,
                        "label": item.get("label") or title,
                        "flags": flags,
                        "severity": severity,
                        "county": "Dallas" if number.startswith("202") and "-" not in number else "Denton" if "-" in number else "",
                        "found_at": iso(),
                        "new": False,
                    }
                )
    return out


def from_targets(targets: list[dict]) -> list[dict]:
    out = []
    for t in targets:
        blob = " ".join(str(t.get(k) or "") for k in ("said", "entity", "instrument", "kind", "source"))
        flags = flags_in(blob)
        nums = INSTRUMENT_RE.findall(blob)
        if not flags and not t.get("document"):
            continue
        if not flags:
            continue
        severity = "critical" if any(f["severity"] == "critical" for f in flags) else (
            "major" if any(f["severity"] == "major" for f in flags) else "minor"
        )
        out.append(
            {
                "id": hash_id("target", t.get("id") or blob),
                "source": t.get("source") or "hunter",
                "entity": t.get("entity") or "",
                "instrument": (nums[0] if nums else t.get("instrument") or ""),
                "label": clip(t.get("said") or "", 160),
                "flags": flags,
                "severity": severity,
                "url": t.get("url") or "",
                "found_at": t.get("found_at") or iso(),
                "new": True,
            }
        )
    return out


def run(*, use_llm: bool = True, seed_patterns: bool = True) -> dict:
    book = load_book(DEFECTS_PATH, empty_defects())
    existing = list(book.get("items") or [])
    targets = list((load_book(NEW_TARGETS_PATH, {"items": []}).get("items") or []))
    fresh = from_targets(targets)
    if seed_patterns and not existing:
        fresh.extend(from_patterns())
    pair_corrections(fresh + existing)
    items, added = merge_items(existing, fresh)
    pair_corrections(items)
    crit = sum(1 for r in items if r.get("severity") == "critical")
    major = sum(1 for r in items if r.get("severity") == "major")
    minor = sum(1 for r in items if r.get("severity") == "minor")
    book["items"] = items
    book["count"] = len(items)
    book["new"] = added
    book["critical"] = crit
    book["major"] = major
    book["minor"] = minor
    save_public(DEFECTS_PATH, book)
    save_private("defects_master.json", {"count": len(items), "new": added, "critical": crit})
    receipts = write_receipts([r for r in fresh if r.get("new")])
    if seed_patterns and added and not receipts:
        receipts = write_receipts(fresh[:5])

    dash = load_dashboard()
    dash["analyst"] = {"last_run": iso(), "new_defects": added, "critical": crit, "major": major, "minor": minor, "receipts": receipts}
    line = f"Analyst {added} new defects · {crit} critical · receipts {receipts} (not sent)"
    if use_llm:
        line = summarize("analyst", {"new": added, "critical": crit, "major": major, "receipts": receipts}) or line
        dash["llm"] = load_crew_state().get("gemini_model") or dash.get("llm") or ""
    push_event(dash, "analyst", line, "alert" if added else "ok")
    if added:
        push_event(dash, "recruiter", "Analyst defects ready for receipt drip — HELD", "hold")
        try:
            from crew.tweets import queue_from_defects

            queued = queue_from_defects(fresh)
            if queued:
                push_event(dash, "recruiter", f"Public posts HELD · {len(queued)} queued", "hold")
        except Exception:  # noqa: BLE001
            pass
        try:
            from crew.graph import run as graph_run

            graph_run(use_llm=False)
        except Exception:  # noqa: BLE001
            pass
    save_dashboard(dash)
    return {"ok": True, "new": added, "count": len(items), "critical": crit, "receipts": receipts}
