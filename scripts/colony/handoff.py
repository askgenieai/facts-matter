#!/usr/bin/env python3
"""Route Hunter findings to Builder, Recruiter, Intelligence, Legal, ntfy.

Never writes wall.json. Never arms Recruiter. Never bakes ntfy into public JS.
"""
from __future__ import annotations

import hashlib
import json
import os
import urllib.error
import urllib.request
from pathlib import Path

from common import (
    COLONY,
    INTEL_FEED,
    UA,
    WAR_ROOM_COLONY,
    iso,
    key_for,
    load_json,
    load_private_leads,
    merge_leads,
    save_json,
    save_private_leads,
    staging_paths,
)

OUTREACH_WORDS = (
    "homeowner",
    "victim",
    "complaint",
    "class action",
    "lawsuit",
    "foreclosure",
    "whistleblower",
    "fraud",
    "quiet title",
)


def hunter_output_dir() -> Path:
    dest = WAR_ROOM_COLONY / "hunter-output"
    try:
        dest.mkdir(parents=True, exist_ok=True)
        return dest
    except OSError:
        local = COLONY / "hunter-output"
        local.mkdir(parents=True, exist_ok=True)
        return local


def write_payload(row: dict, markdown: str = "", data: dict | None = None) -> None:
    dest = hunter_output_dir()
    rid = row.get("id") or key_for(row.get("source") or "hunt", row.get("url") or iso())
    body = markdown or row.get("said") or ""
    try:
        (dest / f"{rid}.md").write_text(body[:20000], encoding="utf-8")
        payload = {"row": row, "data": data or {}, "at": iso()}
        (dest / f"{rid}.json").write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    except OSError:
        return


def ntfy_topic() -> str:
    env = (os.environ.get("COLONY_NTFY_TOPIC") or os.environ.get("NTFY_TOPIC") or "").strip()
    if env:
        return env
    for p in (
        Path.home() / "WAR_ROOM" / "FACTS_MATTER_SECURITY" / "ntfy-topic.txt",
    ):
        if p.exists():
            line = p.read_text(encoding="utf-8").strip().splitlines()
            if line:
                return line[0].strip()
    return ""


def ping_ntfy(title: str, body: str) -> str:
    topic = ntfy_topic()
    if not topic:
        return "ntfy skipped — no COLONY_NTFY_TOPIC"
    url = "https://ntfy.sh/" + topic
    req = urllib.request.Request(
        url,
        data=(body or title).encode("utf-8", "replace"),
        headers={
            "User-Agent": UA,
            "Title": title[:120],
            "Tags": "mag,warning",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            resp.read()
        return "pinged"
    except (urllib.error.URLError, OSError, TimeoutError) as exc:
        return f"ntfy failed: {exc}"


def load_staging() -> tuple[list, Path]:
    for p in staging_paths():
        if p.exists():
            data = load_json(p, {"items": []})
            return list(data.get("items") or []), p
    dest = staging_paths()[0]
    return [], dest


def save_staging(items: list, path: Path) -> None:
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        save_json(path, {"updated": iso(), "items": items})
    except OSError:
        local = staging_paths()[-1]
        local.parent.mkdir(parents=True, exist_ok=True)
        save_json(local, {"updated": iso(), "items": items})


def to_builder(row: dict, markdown: str = "") -> None:
    """New county-clerk instrument → Builder staging. Operator still drops the PDF."""
    items, path = load_staging()
    rid = row.get("id")
    if rid and any(x.get("id") == rid for x in items):
        return
    item = {
        "id": rid or key_for("clerk", row.get("url") or "", row.get("said") or ""),
        "submitted_at": iso(),
        "submitter": "hunter-crawl4ai",
        "claimed_type": "recorded instrument",
        "county": row.get("location") or row.get("county") or "",
        "entity": row.get("entity") or "",
        "instrument": row.get("instrument") or "",
        "url": row.get("url") or "",
        "notes": row.get("said") or "",
        "needs_clerk_check": True,
        "clerk_index_checked": False,
        "status": "holding",
        "filename": "",
        "handoff": "builder",
    }
    items.append(item)
    save_staging(items, path)
    write_payload(row, markdown, {"handoff": "builder"})


def to_recruiter(row: dict) -> None:
    """CFPB / complaint hit → private lead queue. Outreach stays false."""
    lead = dict(row)
    lead["handoff"] = "recruiter"
    lead["potential_lead"] = True
    lead["outreach"] = False
    lead["kind"] = lead.get("kind") or "research"
    merged = merge_leads(load_private_leads(), [lead])
    save_private_leads(merged)
    write_payload(lead, lead.get("said") or "")


def outreach_worthy(title: str, body: str = "") -> bool:
    blob = f"{title} {body}".lower()
    return any(w in blob for w in OUTREACH_WORDS)


def to_intel(item: dict) -> None:
    """News, site change, court filing → Intelligence feed. Optional Legal flag."""
    feed = load_json(
        INTEL_FEED,
        {"updated": iso(), "last_scan": iso(), "queries": [], "new_findings": 0, "items": [], "inbox": []},
    )
    items = feed.get("items") or []
    known = {x.get("id") for x in items}
    hid = item.get("id") or hashlib.sha256(
        ((item.get("url") or "") + "|" + (item.get("title") or "")).encode()
    ).hexdigest()[:16]
    if hid in known:
        return
    record = {
        "id": hid,
        "at": iso(),
        "title": item.get("title") or "",
        "url": item.get("url") or "",
        "source": item.get("source") or "Hunter",
        "query": item.get("query") or "",
        "published": item.get("published") or "",
        "kind": item.get("kind") or "alert",
        "engine": item.get("engine") or "Crawl4AI",
    }
    if item.get("legal_review"):
        record["legal_review"] = True
        record["kind"] = "legal_review"
    if item.get("outreach_worthy"):
        record["outreach_worthy"] = True
    items.insert(0, record)
    inbox = feed.get("inbox") or []
    note = "Hunter staged this for review. Drop a clerk PDF into files/ and run npm run rebuild to put it on the wall."
    if item.get("legal_review"):
        note = "Flagged for Legal Team review. Not auto-filed."
    inbox.append({"id": hid, "title": record["title"], "url": record["url"], "note": note})
    feed["items"] = items[:200]
    feed["inbox"] = inbox[-100:]
    feed["new_findings"] = int(feed.get("new_findings") or 0) + 1
    feed["last_scan"] = iso()
    feed["updated"] = iso()
    INTEL_FEED.parent.mkdir(parents=True, exist_ok=True)
    save_json(INTEL_FEED, feed)
    write_payload(record, item.get("markdown") or record["title"])
