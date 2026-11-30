#!/usr/bin/env python3
"""Facts Matter War Room drip.

Picks the next public-record notice for the current escalation week,
CCs a random operation participant, sends through Twilio Email or SMTP
when keys exist, and writes a public log with no recipient emails.

Does not send unless FACTS_MATTER_DRIP_SEND=1 and a transport is ready.
Twilio API keys alone do not arm drip send.
"""
from __future__ import annotations

import json
import os
import random
import smtplib
import sys
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PUBLIC = ROOT / "content" / "war-room"
CANONICAL = "https://factsmatterproject.org/"


def now() -> datetime:
    return datetime.now(timezone.utc)


def iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def load_json(path: Path, fallback):
    if not path.exists():
        return fallback
    return json.loads(path.read_text())


def save_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2) + "\n")


def contacts() -> dict:
    raw = os.environ.get("DRIP_CONTACTS_JSON") or ""
    if raw.strip():
        return json.loads(raw)
    for p in (
        ROOT / "content" / "war-room" / "private-contacts.json",
        Path.home() / "WAR_ROOM" / "FACTS_MATTER_SECURITY" / "drip-contacts.json",
    ):
        if p.exists():
            return load_json(p, {})
    return {}


def week_and_pace(started: datetime) -> tuple[int, str, int, str]:
    days = max(0, (now() - started).days)
    if days < 7:
        return 1, "homeowners", 7, "One notice every 6–8 hours"
    if days < 14:
        return 2, "federal", 4, "Stepped up — about every 4 hours"
    if days < 21:
        return 3, "local", 2, "Stepped up — about every 2 hours"
    return 4, "media", 1, "Accelerated — about every hour"


def site_link(tier: str) -> str:
    if tier == "homeowners":
        return CANONICAL + "carolcorp/#find-your-name"
    if tier in {"federal", "local"}:
        return CANONICAL + "carolcorp/#fight-back"
    return CANONICAL + "press/"


def body_for(org: str, tier: str) -> str:
    link = site_link(tier)
    return (
        f"{org},\n\n"
        "Facts Matter publishes recorded instruments, court filings, and government database entries.\n\n"
        f"The public-record packet that names this desk is here:\n{link}\n\n"
        "This notice exists because a name on a public record sits on a defective title chain. "
        "It is not legal advice and it is not a settlement communication.\n\n"
        f"Facts Matter Public Records Desk\n{CANONICAL}\n"
    )


def colony_mailer():
    sys.path.insert(0, str(ROOT / "scripts" / "colony"))
    from common import load_colony_env
    import mailer as module

    load_colony_env()
    return module


def send_sendgrid(to_email: str, cc: str | None, subject: str, body: str, from_email: str) -> None:
    key = os.environ.get("SENDGRID_API_KEY") or ""
    payload = {
        "personalizations": [
            {
                "to": [{"email": to_email}],
                **({"cc": [{"email": cc}]} if cc else {}),
            }
        ],
        "from": {"email": from_email, "name": "Facts Matter Public Records Desk"},
        "subject": subject,
        "content": [{"type": "text/plain", "value": body}],
    }
    req = urllib.request.Request(
        "https://api.sendgrid.com/v3/mail/send",
        data=json.dumps(payload).encode(),
        headers={
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        resp.read()


def send_smtp(to_email: str, cc: str | None, subject: str, body: str) -> None:
    host = os.environ.get("SMTP_HOST") or ""
    user = os.environ.get("SMTP_USER") or ""
    password = os.environ.get("SMTP_PASS") or ""
    port = int(os.environ.get("SMTP_PORT") or 587)
    from_email = os.environ.get("SMTP_TIPS_EMAIL") or user
    if not (host and user and password and from_email):
        raise RuntimeError("SMTP is not configured")
    msg = EmailMessage()
    msg["From"] = f"Facts Matter Public Records Desk <{from_email}>"
    msg["To"] = to_email
    if cc:
        msg["Cc"] = cc
    msg["Subject"] = subject
    msg.set_content(body)
    with smtplib.SMTP(host, port, timeout=30) as client:
        client.ehlo()
        client.starttls()
        client.ehlo()
        client.login(user, password)
        client.send_message(msg)


def transport_ready() -> tuple[bool, bool]:
    mail = colony_mailer()
    sg = mail.email_ready()
    smtp = bool(os.environ.get("SMTP_HOST") and os.environ.get("SMTP_USER") and os.environ.get("SMTP_PASS"))
    return sg, smtp


def pick_target(book: dict, tier: str, sent_ids: set[str]) -> dict | None:
    pool = [row for row in (book.get(tier) or []) if row.get("email") and "@" in row.get("email", "") and "REPLACE" not in row.get("email", "")]
    unused = [row for row in pool if (row.get("id") or row.get("org")) not in sent_ids]
    choice = unused or pool
    return random.choice(choice) if choice else None


def main() -> int:
    send_flag = os.environ.get("FACTS_MATTER_DRIP_SEND") == "1"
    state = load_json(PUBLIC / "state.json", {})
    log = load_json(PUBLIC / "log.json", {"events": []})
    book = contacts()
    started = datetime.fromisoformat(str(state.get("started_at", "2026-11-28T06:00:00Z")).replace("Z", "+00:00"))
    week, tier, hours, pace = week_and_pace(started)
    sg, smtp = transport_ready()
    events = log.get("events") or []
    sent_ids = {e.get("target_id") for e in events if e.get("tier") == tier}

    queue_src = book.get(tier) or []
    public_queue = []
    for row in queue_src[:5]:
        if tier == "homeowners":
            public_queue.append({"org": f"Household #{row.get('n') or '?'} of 35 — recorded PMG → Fund 1 assignment", "tier": tier})
        else:
            public_queue.append({"org": row.get("org") or row.get("id") or "Target", "tier": tier})
    if not public_queue:
        public_queue = (state.get("queue") or [])[:5]

    try:
        nxt = datetime.fromisoformat(str(state.get("next_send") or "").replace("Z", "+00:00"))
    except ValueError:
        nxt = now() + timedelta(hours=hours)
    due = nxt <= now()

    target = pick_target(book, tier, sent_ids)
    cc_pool = [p for p in (book.get("operation") or []) if p.get("email") and "REPLACE" not in p.get("email", "")]
    cc = random.choice(cc_pool) if cc_pool else None
    did_send = False

    if send_flag and due and target and (sg or smtp):
        org = target.get("org") or f"Household #{target.get('n')}"
        subject = f"Public records — {org} — Facts Matter"
        body = body_for(org, tier)
        to_email = target["email"]
        cc_email = cc["email"] if cc else None
        try:
            if sg:
                colony_mailer().send_notice(
                    to_email,
                    subject,
                    body,
                    os.environ.get("TWILIO_EMAIL_FROM")
                    or os.environ.get("SENDGRID_FROM")
                    or "factsmatter.tips@gmail.com",
                )
            else:
                send_smtp(to_email, cc_email, subject, body)
            events.append(
                {
                    "at": iso(now()),
                    "tier": tier,
                    "org": org,
                    "target_id": target.get("id") or org,
                    "cc": "operation participant" if cc_email else "",
                    "public": f"{org} — package sent. CC to an operation participant.",
                }
            )
            did_send = True
            nxt = now() + timedelta(hours=hours)
        except (urllib.error.URLError, OSError, RuntimeError) as exc:
            print("drip send failed:", exc, file=sys.stderr)
    elif due:
        nxt = now() + timedelta(hours=hours)

    state.update(
        {
            "week": week,
            "cadence_hours": hours,
            "pace_label": pace,
            "smtp_ready": smtp,
            "sendgrid_ready": sg,
            "queue": public_queue,
            "next_send": iso(nxt),
        }
    )

    log["updated"] = iso(now())
    log["events"] = events[-200:]
    save_json(PUBLIC / "state.json", state)
    save_json(PUBLIC / "log.json", log)
    print(f"week={week} tier={tier} cadence={hours}h send={'yes' if did_send else 'no'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
