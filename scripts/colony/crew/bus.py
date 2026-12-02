"""Shared JSON bus for the four crew agents.

Public files never get emails, phones, or skip-traced names.
Private copies live under WAR_ROOM/FACTS_MATTER_SECURITY/colony/crew/.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import sys
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parents[1]
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

from common import (  # noqa: E402
    COLONY,
    ROOT,
    WAR_ROOM_COLONY,
    iso,
    load_json,
    save_json,
)

DATA_COLONY = ROOT / "data" / "colony"
PRIVATE_CREW = WAR_ROOM_COLONY / "crew"
RECEIPTS_DIR = PRIVATE_CREW / "receipts"
SHOTS_DIR = PRIVATE_CREW / "shots"

NEW_TARGETS_PATH = COLONY / "new_targets.json"
OUTREACH_LOG_PATH = COLONY / "outreach_log.json"
DEFECTS_PATH = COLONY / "defects_master.json"
GUARD_LOG_PATH = COLONY / "guard_log.json"
DASHBOARD_PATH = COLONY / "colony_dashboard.json"
GUARD_STATE_PATH = COLONY / "guard-state.json"
GUARD_TARGETS_PATH = COLONY / "guard-targets.json"
CREW_STATE_PATH = COLONY / "crew-state.json"
OTS_MANIFEST_PATH = COLONY / "ots-manifest.json"
CLERK_WATCH_PATH = COLONY / "clerk-watch.json"
TWEET_QUEUE_PATH = COLONY / "tweet-queue.json"
EDGAR_WATCH_PATH = COLONY / "edgar-watch.json"

EMAIL_RE = re.compile(r"[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}", re.I)
# Separators required so 12-digit Dallas instruments, 10-digit SOS numbers,
# and SEC CIKs are not treated as phone numbers.
PHONE_RE = re.compile(
    r"(?:\+1[-.\s]*)?(?:\(\d{3}\)|\b\d{3}[-.\s])[-.\s]*\d{3}[-.\s]\d{4}\b"
)

PUBLIC_PACK = (
    NEW_TARGETS_PATH,
    OUTREACH_LOG_PATH,
    DEFECTS_PATH,
    GUARD_LOG_PATH,
    DASHBOARD_PATH,
    GUARD_STATE_PATH,
    CREW_STATE_PATH,
)

SENDER_ROTATION = (
    "evidence@factsmatterproject.org",
    "alerts@factsmatterproject.org",
    "notices@factsmatterproject.org",
    "records@factsmatterproject.org",
    "compliance@factsmatterproject.org",
)

# Hard hold. Flip only after Brad confirms outreach for this crew.
CREW_SEND_ARMED = False


def hash_id(*parts: str) -> str:
    raw = "|".join(str(p or "") for p in parts)
    return hashlib.sha256(raw.encode("utf-8", "replace")).hexdigest()[:16]


def strip_pii(text: str) -> str:
    s = EMAIL_RE.sub("[email]", text or "")
    s = PHONE_RE.sub("[phone]", s)
    return s


def clip(text: str, n: int = 280) -> str:
    t = re.sub(r"\s+", " ", strip_pii(text or "")).strip()
    return t[: n - 1] + "…" if len(t) > n else t


def public_target(row: dict) -> dict:
    return {
        "id": row.get("id") or hash_id(row.get("source") or "", row.get("url") or "", row.get("said") or ""),
        "source": row.get("source") or "",
        "entity": row.get("entity") or "",
        "url": row.get("url") or "",
        "said": clip(str(row.get("said") or "")),
        "instrument": row.get("instrument") or "",
        "kind": row.get("kind") or "research",
        "handoff": row.get("handoff") or "",
        "found_at": row.get("found_at") or iso(),
        "location": clip(str(row.get("location") or ""), 80),
        "document": bool(row.get("document") or row.get("instrument")),
    }


def empty_targets() -> dict:
    return {"updated": iso(), "count": 0, "new": 0, "items": []}


def empty_outreach() -> dict:
    return {
        "updated": iso(),
        "send_armed": False,
        "status": "HELD",
        "composed": 0,
        "sent": 0,
        "held": 0,
        "followups_queued": 0,
        "pdl": "skipped",
        "events": [],
    }


def empty_defects() -> dict:
    return {"updated": iso(), "count": 0, "new": 0, "critical": 0, "major": 0, "minor": 0, "items": []}


def empty_guard() -> dict:
    return {"updated": iso(), "checks": 0, "changes": 0, "alerts": 0, "events": []}


def empty_dashboard() -> dict:
    return {
        "updated": iso(),
        "status": "LIVE",
        "llm": "",
        "recruiter": {"send_armed": False, "status": "HELD"},
        "hunter": {"last_run": "", "new_targets": 0, "sources": {}},
        "analyst": {"last_run": "", "new_defects": 0},
        "guard": {"last_run": "", "changes": 0, "pmg": "ONLINE — MONITORING"},
        "upgrades": {
            "stamp": {"status": "OFF"},
            "clerks": {"status": "OFF"},
            "tweets": {"status": "HELD"},
            "graph": {"status": "OFF"},
            "forensics": {"status": "OFF"},
            "edgar": {"status": "OFF"},
            "voice": {"status": "HELD"},
            "osint": {"status": "PRIVATE"},
            "briefs": {"status": "OFF"},
        },
        "events": [],
    }


def load_book(path: Path, fallback) -> dict:
    data = load_json(path, fallback)
    return data if isinstance(data, dict) else dict(fallback)


def save_public(path: Path, data: dict) -> None:
    data = dict(data)
    data["updated"] = iso()
    save_json(path, data)
    dest = DATA_COLONY / path.name
    try:
        save_json(dest, data)
    except OSError:
        pass


def save_private(name: str, data: dict) -> None:
    try:
        PRIVATE_CREW.mkdir(parents=True, exist_ok=True)
        os.chmod(PRIVATE_CREW, 0o700)
        save_json(PRIVATE_CREW / name, data)
    except OSError:
        pass


def merge_items(existing: list, fresh: list, key: str = "id", cap: int = 400) -> tuple[list, int]:
    seen = {str(row.get(key) or "") for row in existing}
    added = 0
    out = list(existing)
    for row in fresh:
        rid = str(row.get(key) or "")
        if not rid or rid in seen:
            continue
        seen.add(rid)
        out.append(row)
        added += 1
    if len(out) > cap:
        out = out[-cap:]
    return out, added


def push_event(dashboard: dict, agent: str, text: str, kind: str = "scan") -> None:
    events = list(dashboard.get("events") or [])
    events.append({"at": iso(), "agent": agent, "text": clip(text, 180), "kind": kind})
    dashboard["events"] = events[-40:]


def load_dashboard() -> dict:
    data = load_book(DASHBOARD_PATH, empty_dashboard())
    data.setdefault("recruiter", {"send_armed": False, "status": "HELD"})
    data["recruiter"]["send_armed"] = False
    data["recruiter"]["status"] = "HELD"
    return data


def save_dashboard(data: dict) -> None:
    data["recruiter"] = {"send_armed": False, "status": "HELD"}
    save_public(DASHBOARD_PATH, data)


def load_crew_state() -> dict:
    return load_book(CREW_STATE_PATH, {"gemini_model": "", "updated": ""})


def save_crew_state(state: dict) -> None:
    state["updated"] = iso()
    save_json(CREW_STATE_PATH, state)


def gha() -> bool:
    return os.environ.get("GITHUB_ACTIONS") == "true"


def operator_alert(text: str, *, agent: str = "guard", item: str = "operator alert") -> str:
    """SMS Brad. Recruiter outreach stays held. Budget 1 cent."""
    if os.environ.get("FACTS_MATTER_CREW_ALERT") == "0":
        return "suppressed"
    if CREW_SEND_ARMED:
        return "refusing while crew send is armed"
    to_phone = (os.environ.get("FACTS_MATTER_OPERATOR_SMS") or "").strip()
    if not to_phone:
        return "no operator number"
    try:
        import recruit

        # send_sms / quo_sms already authorize $0.01. Do not pre-authorize here.
        recruit.send_sms(to_phone, clip(text, 220))
        return "sms"
    except Exception as exc:  # noqa: BLE001
        return f"sms-fail {type(exc).__name__}"
