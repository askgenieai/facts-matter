"""Recruiter — compose outreach. NEVER sends until Brad confirms.

Hard hold: CREW_SEND_ARMED is False. FACTS_MATTER_COLONY_SEND is ignored.
"""
from __future__ import annotations

import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parents[1]
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

from common import iso, load_colony_env  # noqa: E402
from crew.bus import (  # noqa: E402
    CREW_SEND_ARMED,
    DEFECTS_PATH,
    NEW_TARGETS_PATH,
    OUTREACH_LOG_PATH,
    SENDER_ROTATION,
    clip,
    empty_outreach,
    hash_id,
    load_book,
    load_crew_state,
    load_dashboard,
    push_event,
    save_dashboard,
    save_private,
    save_public,
)
from crew.llm import summarize  # noqa: E402

load_colony_env()

SITE = "https://factsmatterproject.org/"
UNSUB = "https://factsmatterproject.org/unsubscribe/"
QUESTION = "Did you know that recorded file is on the public site?"


def send_allowed() -> bool:
    if os.environ.get("FACTS_MATTER_CREW_HOLD") == "1":
        return False
    if not CREW_SEND_ARMED:
        return False
    if os.environ.get("FACTS_MATTER_CREW_SEND") != "1":
        return False
    return False  # still held until Brad confirms this crew


def sender_for(index: int) -> str:
    return SENDER_ROTATION[index % len(SENDER_ROTATION)]


def compose_email(target: dict, sender: str, followup: bool = False) -> dict:
    entity = target.get("entity") or "a named entity on the chain"
    loc = target.get("location") or "the recorded property"
    kind = "followup" if followup else "first"
    subject = "Public records on your title" if not followup else "Following up — public records on the title"
    body = (
        f"Public records involving {entity} sit on the chain at {loc}.\n\n"
        f"{QUESTION}\n{SITE}\n\n"
        "This is an automated public-records notice from Facts Matter, "
        "operated by B&N Digital Holdings Trust. It is not legal advice.\n\n"
        f"Unsubscribe: {UNSUB}\n"
        "Facts Matter / B&N Digital Holdings Trust\n"
        "10018 Church Road\nDallas, TX 75238"
    )
    sms = (
        f"Public records on {entity} may affect title at {loc}. {QUESTION} {SITE} "
        "Reply STOP to end. Facts Matter / B&N Digital Holdings Trust"
    )
    return {
        "id": hash_id("compose", target.get("id") or "", kind, iso()),
        "target_id": target.get("id") or "",
        "at": iso(),
        "kind": kind,
        "channel": "email+sms",
        "from": sender,
        "from_sms": "rotation",
        "status": "held",
        "subject": subject,
        "body_clip": clip(body, 220),
        "sms_clip": clip(sms, 160),
        "entity": entity,
    }


def pdl_status() -> str:
    if not (os.environ.get("PDL_API_KEY") or "").strip():
        return "skipped — PDL_API_KEY empty"
    return "keyed — not called while recruiter is HELD"


def parse_at(raw: str) -> datetime | None:
    if not raw:
        return None
    try:
        return datetime.fromisoformat(str(raw).replace("Z", "+00:00"))
    except ValueError:
        return None


def run(*, use_llm: bool = True) -> dict:
    log = load_book(OUTREACH_LOG_PATH, empty_outreach())
    targets = list((load_book(NEW_TARGETS_PATH, {"items": []}).get("items") or []))
    defects = list((load_book(DEFECTS_PATH, {"items": []}).get("items") or []))
    events = list(log.get("events") or [])
    already = {e.get("target_id") for e in events if e.get("kind") == "first"}
    composed = 0
    followups = 0

    drip = [d for d in defects if d.get("severity") in {"critical", "major"}][:8]

    for i, target in enumerate(targets):
        tid = target.get("id") or ""
        if not tid:
            continue
        sender = sender_for(i)
        if tid not in already:
            events.append(compose_email(target, sender, followup=False))
            if drip:
                events[-1]["receipt_hook"] = drip[i % len(drip)].get("id") or ""
            composed += 1
            continue
        first = next((e for e in events if e.get("target_id") == tid and e.get("kind") == "first"), None)
        followed = any(e.get("target_id") == tid and e.get("kind") == "followup" for e in events)
        at = parse_at((first or {}).get("at") or "")
        if first and not followed and at and datetime.now(timezone.utc) - at >= timedelta(hours=72):
            events.append(compose_email(target, sender, followup=True))
            followups += 1

    log["events"] = events[-500:]
    log["composed"] = int(log.get("composed") or 0) + composed + followups
    log["held"] = int(log.get("held") or 0) + composed + followups
    log["sent"] = 0
    log["send_armed"] = False
    log["status"] = "HELD"
    log["followups_queued"] = followups
    log["pdl"] = pdl_status()
    log["would_send"] = send_allowed()
    save_public(OUTREACH_LOG_PATH, log)
    save_private(
        "outreach_log.json",
        {
            "updated": iso(),
            "status": "HELD",
            "composed": composed,
            "followups": followups,
            "pdl": log["pdl"],
            "note": "No destinations, emails, or phones stored. Recruiter did not send.",
        },
    )

    dash = load_dashboard()
    dash["recruiter"] = {"send_armed": False, "status": "HELD", "last_run": iso(), "composed": composed, "followups": followups}
    line = f"Recruiter HELD — composed {composed}, follow-ups {followups}, sent 0"
    if use_llm:
        line = summarize("recruiter", {"composed": composed, "followups": followups, "sent": 0, "status": "HELD"}) or line
        dash["llm"] = load_crew_state().get("gemini_model") or dash.get("llm") or ""
    push_event(dash, "recruiter", line, "hold")
    save_dashboard(dash)
    return {
        "ok": True,
        "send_armed": False,
        "composed": composed,
        "followups": followups,
        "sent": 0,
        "pdl": log["pdl"],
    }
