"""Public-post queue for new defects.

Composes instrument + entity copy only. No addresses, phones, or household
names. Live post stays HELD until FACTS_MATTER_TWEET_SEND=1 and a post token
exists. Do not create a new vendor account.
"""
from __future__ import annotations

import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parents[1]
ROOT = SCRIPTS.parents[1]
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

from common import iso, load_colony_env, load_json  # noqa: E402
from crew.bus import (  # noqa: E402
    COLONY,
    DEFECTS_PATH,
    clip,
    hash_id,
    load_book,
    load_dashboard,
    push_event,
    save_dashboard,
    save_private,
    save_public,
    strip_pii,
)

load_colony_env()

QUEUE_PATH = COLONY / "tweet-queue.json"
TWEET_SEND = False  # hard hold; also requires FACTS_MATTER_TWEET_SEND=1
LINK = "factsmatterproject.org/carolcorp"
DEFECT_LABEL = {
    "double_assignment": "double assignment",
    "void_instrument": "void instrument",
    "sayre_notarization": "notary defect",
    "correction_agreement": "correction agreement",
    "backdated": "backdated instrument",
    "blank_fields": "blank fields",
    "wrong_instrument": "wrong instrument number",
    "name_swap": "name swap",
    "triple_stack": "triple-stack assignment",
}
ADDR_RE = re.compile(r"\b\d{3,6}\s+\w+\s+(st|street|rd|road|ave|dr|ln|ct|blvd|way)\b", re.I)


def send_armed() -> bool:
    if not TWEET_SEND:
        return False
    return (os.environ.get("FACTS_MATTER_TWEET_SEND") or "").strip() == "1"


def token() -> str:
    return (
        (os.environ.get("BUFFER_ACCESS_TOKEN") or "").strip()
        or (os.environ.get("TWITTER_BEARER_TOKEN") or "").strip()
        or (os.environ.get("X_API_KEY") or "").strip()
    )


def empty_queue() -> dict:
    return {
        "updated": iso(),
        "status": "HELD",
        "send_armed": False,
        "composed": 0,
        "posted": 0,
        "held": 0,
        "items": [],
    }


def compose_text(row: dict) -> str:
    flags = row.get("flags") or []
    code = (flags[0].get("code") if flags else "") or "title defect"
    kind = DEFECT_LABEL.get(code, code.replace("_", " ") or "title defect")
    num = str(row.get("instrument") or "").strip() or "unnumbered"
    county = str(row.get("county") or "").strip() or "Texas"
    entity = ADDR_RE.sub("[property]", strip_pii(str(row.get("entity") or "CarolCorp")))
    kind = ADDR_RE.sub("[property]", strip_pii(kind))
    county = ADDR_RE.sub("[property]", strip_pii(county))
    # Keep the instrument number intact. Do not run strip_pii on the assembled body.
    body = (
        f"NEW: {kind} found on {entity} pipeline. "
        f"Instrument #{num}. {county} County. "
        f"Same pipeline. Same notary. {LINK}"
    )
    body = ADDR_RE.sub("[property]", body)
    if len(body) > 260:
        body = body[:257] + "…"
    return body


def queue_from_defects(rows: list[dict] | None = None) -> list[dict]:
    if rows is None:
        data = load_json(DEFECTS_PATH, {}) or {}
        rows = list(data.get("items") or [])
    q = load_book(QUEUE_PATH, empty_queue())
    seen = {str(r.get("id") or "") for r in q.get("items") or []}
    added = []
    items = list(q.get("items") or [])
    for row in rows:
        rid = hash_id("tweet", row.get("id") or "", row.get("instrument") or "")
        if rid in seen:
            for existing in items:
                if existing.get("id") == rid and existing.get("status") == "HELD":
                    existing["text"] = compose_text(row)
                    existing["instrument"] = row.get("instrument") or existing.get("instrument") or ""
            continue
        if not (row.get("instrument") or row.get("flags")):
            continue
        item = {
            "id": rid,
            "status": "HELD",
            "text": compose_text(row),
            "instrument": row.get("instrument") or "",
            "county": row.get("county") or "",
            "entity": strip_pii(str(row.get("entity") or "CarolCorp")),
            "defect": ((row.get("flags") or [{}])[0].get("code") if row.get("flags") else ""),
            "composed_at": iso(),
        }
        items.append(item)
        seen.add(rid)
        added.append(item)
    q["items"] = items[-200:]
    q["composed"] = len(q["items"])
    q["held"] = sum(1 for r in q["items"] if r.get("status") == "HELD")
    q["posted"] = sum(1 for r in q["items"] if r.get("status") == "posted")
    q["send_armed"] = False
    q["status"] = "HELD"
    save_public(QUEUE_PATH, q)
    return added


def _post_one(item: dict) -> dict:
    """Live post path. Unreachable while TWEET_SEND is False."""
    tok = token()
    if not tok:
        item["status"] = "HELD"
        item["note"] = "no post token"
        return item
    # Existing Buffer token only. Do not create an account.
    url = "https://api.bufferapp.com/1/updates/create.json"
    profile = (os.environ.get("BUFFER_PROFILE_ID") or "").strip()
    if not profile:
        item["status"] = "HELD"
        item["note"] = "no profile id"
        return item
    body = urllib.parse.urlencode(
        {"text": item.get("text") or "", "profile_ids[]": profile, "access_token": tok}
    ).encode()
    req = urllib.request.Request(url, data=body, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            item["status"] = "posted"
            item["posted_at"] = iso()
            item["http"] = resp.status
    except urllib.error.HTTPError as exc:
        item["status"] = "HELD"
        item["note"] = f"HTTP {exc.code}"
    except OSError as exc:
        item["status"] = "HELD"
        item["note"] = type(exc).__name__
    return item


def run(*, use_llm: bool = False, post: bool = False) -> dict:
    added = queue_from_defects()
    q = load_book(QUEUE_PATH, empty_queue())
    posted = 0
    if post and send_armed() and token():
        for item in q.get("items") or []:
            if item.get("status") != "HELD":
                continue
            _post_one(item)
            if item.get("status") == "posted":
                posted += 1
        q["posted"] = sum(1 for r in q["items"] if r.get("status") == "posted")
        q["held"] = sum(1 for r in q["items"] if r.get("status") == "HELD")
        save_public(QUEUE_PATH, q)
    save_private("tweet-queue.json", {"composed": q.get("composed") or 0, "posted": 0, "held": True})
    dash = load_dashboard()
    dash.setdefault("upgrades", {})
    dash["upgrades"]["tweets"] = {"status": "HELD", "queued": q.get("composed") or 0, "posted": 0}
    push_event(dash, "recruiter", f"Public posts HELD · {len(added)} queued", "hold")
    save_dashboard(dash)
    return {
        "ok": True,
        "status": "HELD",
        "send_armed": False,
        "added": len(added),
        "queued": q.get("composed") or 0,
        "posted": 0,
        "sample": (added[0]["text"] if added else (q.get("items") or [{}])[-1].get("text") if q.get("items") else ""),
    }
