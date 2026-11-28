#!/usr/bin/env python3
"""Write a public-records notice for one desk contact."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from store import contacts_for, email_key, load

SITE = "https://askgenieai.github.io/facts-matter/"


def sent_recently(log: dict, email: str, days: int) -> bool:
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    key = email_key(email)
    for row in log.get("sends") or []:
        if email_key(row.get("email")) != key:
            continue
        try:
            when = datetime.fromisoformat((row.get("at") or "").replace("Z", "+00:00"))
        except ValueError:
            continue
        if when >= cutoff:
            return True
    return False


def queue_for(agent_id: str, limit: int = 8) -> list[dict]:
    agents = load("agents.json")
    days = int(agents.get("dedup_days") or 30)
    log = load("log.json")
    rows = contacts_for(agent_id)
    rows = sorted(rows, key=lambda c: (c.get("priority") or 9, c.get("org") or ""))
    out = []
    seen = set()
    for row in rows:
        key = email_key(row.get("email"))
        if not key or key in seen:
            continue
        if sent_recently(log, key, days):
            continue
        seen.add(key)
        out.append(row)
        if len(out) >= limit:
            break
    return out


def letter(agent: dict, contact: dict) -> dict:
    url = SITE + (agent.get("url") or "")
    org = contact.get("org") or "the public desk"
    beat = contact.get("beat") or "this subject"
    jurisdiction = contact.get("jurisdiction") or "the relevant jurisdiction"
    issue = agent.get("issue") or "public records on this archive"
    subject = f"Public records — {agent.get('short') or agent.get('name')} — Facts Matter"
    body = (
        f"{org},\n\n"
        "Facts Matter is a public-records archive of recorded instruments, "
        "court filings, and corporate records.\n\n"
        f"Public records documenting {issue} are available for review at {url}\n\n"
        f"Those materials are clerk-recorded instruments and other public filings "
        f"relevant to {jurisdiction} and to a {beat} desk. This message is a "
        "public-records notice. It is not a settlement communication and it is "
        "not legal advice.\n\n"
        f"If this is the wrong recipient, please route the notice to the unit "
        f"that reviews {beat}.\n\n"
        "Facts Matter Public Records Desk\n"
        f"{SITE}\n"
    )
    return {
        "to_org": org,
        "to_role": contact.get("role") or "",
        "to_email": contact.get("email") or "",
        "contact_id": contact.get("id") or "",
        "subject": subject,
        "body": body,
        "url": url,
    }
