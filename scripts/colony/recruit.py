#!/usr/bin/env python3
"""The Recruiter — one public-records notice, then one follow-up.

Sends only when FACTS_MATTER_COLONY_SEND=1 and a transport is ready.
Reddit / review / CFPB research rows are never mailed.
Voice and SMS wait on TCPA consent flags.
"""
from __future__ import annotations

import json
import os
import smtplib
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta
from email.message import EmailMessage
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import (
    AGENTS_PATH,
    CANONICAL,
    POSTAL,
    PUBLIC_PATH,
    TEMPLATE,
    UA,
    fill_template,
    iso,
    is_suppressed,
    load_json,
    load_private_leads,
    load_public,
    load_suppression,
    now,
    recruiter_state_paths,
    save_json,
    save_private_leads,
    write_admin_desk,
)

UNSUB = "factsmatter.tips@gmail.com"
WORKING = CANONICAL + "carolcorp/#find-your-name"


def agents_template() -> str:
    data = load_json(AGENTS_PATH, {})
    return data.get("template") or TEMPLATE


def can_contact(lead: dict, suppression: dict) -> str:
    if not lead.get("outreach"):
        return "research"
    if lead.get("adult") is not True:
        return "not_adult"
    if lead.get("age") is not None:
        try:
            if int(lead.get("age")) < 18:
                return "under_18"
        except (TypeError, ValueError):
            return "not_adult"
    email = str(lead.get("email") or "")
    if "@" not in email or "REPLACE" in email.upper():
        return "no_email"
    if not str(lead.get("address") or "").strip():
        return "no_address"
    if is_suppressed(lead, suppression):
        return "suppressed"
    if lead.get("status") == "cold":
        return "cold"
    return ""


def notice_body(lead: dict, followup: bool = False) -> str:
    text = fill_template(str(lead.get("address") or ""), str(lead.get("entity") or ""), agents_template())
    head = "Following up on a public-records notice.\n\n" if followup else ""
    return (
        f"{head}{text}\n\n"
        f"Working archive: {WORKING}\n\n"
        "This notice references public records only. It is not legal advice.\n\n"
        f"Unsubscribe: email {UNSUB} with the subject UNSUBSCRIBE.\n\n"
        f"{POSTAL}\n"
    )


def sms_body(lead: dict) -> str:
    addr = str(lead.get("address") or "your property")
    return (
        f"Public records may show a title defect at {addr}. Review documents at {WORKING} "
        "Automated notice from Facts Matter / B&N Digital Holdings Trust. Reply STOP to opt out."
    )


def send_sendgrid(to_email: str, subject: str, body: str, from_email: str) -> None:
    key = os.environ.get("SENDGRID_API_KEY") or ""
    payload = {
        "personalizations": [{"to": [{"email": to_email}]}],
        "from": {"email": from_email, "name": "Facts Matter / B&N Digital Holdings Trust"},
        "subject": subject,
        "content": [{"type": "text/plain", "value": body}],
        "headers": {"List-Unsubscribe": f"<mailto:{UNSUB}?subject=UNSUBSCRIBE>"},
    }
    req = urllib.request.Request(
        "https://api.sendgrid.com/v3/mail/send",
        data=json.dumps(payload).encode(),
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json", "User-Agent": UA},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        resp.read()


def send_smtp(to_email: str, subject: str, body: str) -> None:
    host = os.environ.get("SMTP_HOST") or ""
    user = os.environ.get("SMTP_USER") or ""
    password = os.environ.get("SMTP_PASS") or ""
    port = int(os.environ.get("SMTP_PORT") or 587)
    from_email = os.environ.get("SMTP_TIPS_EMAIL") or user
    if not (host and user and password and from_email):
        raise RuntimeError("SMTP is not configured")
    msg = EmailMessage()
    msg["From"] = f"Facts Matter / B&N Digital Holdings Trust <{from_email}>"
    msg["To"] = to_email
    msg["Subject"] = subject
    msg["List-Unsubscribe"] = f"<mailto:{UNSUB}?subject=UNSUBSCRIBE>"
    msg.set_content(body)
    with smtplib.SMTP(host, port, timeout=30) as client:
        client.ehlo()
        client.starttls()
        client.ehlo()
        client.login(user, password)
        client.send_message(msg)


def twilio_sms(to_phone: str, body: str) -> None:
    sid = os.environ.get("TWILIO_ACCOUNT_SID") or ""
    token = os.environ.get("TWILIO_AUTH_TOKEN") or ""
    frm = os.environ.get("TWILIO_FROM") or ""
    if not (sid and token and frm):
        raise RuntimeError("Twilio SMS is not configured")
    url = f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json"
    data = urllib.parse.urlencode({"To": to_phone, "From": frm, "Body": body}).encode()
    req = urllib.request.Request(url, data=data, method="POST")
    auth = urllib.request.HTTPPasswordMgrWithDefaultRealm()
    auth.add_password(None, url, sid, token)
    opener = urllib.request.build_opener(urllib.request.HTTPBasicAuthHandler(auth))
    with opener.open(req, timeout=30) as resp:
        resp.read()


def twilio_voice(to_phone: str, script: str) -> None:
    sid = os.environ.get("TWILIO_ACCOUNT_SID") or ""
    token = os.environ.get("TWILIO_AUTH_TOKEN") or ""
    frm = os.environ.get("TWILIO_VOICE_FROM") or os.environ.get("TWILIO_FROM") or ""
    if not (sid and token and frm):
        raise RuntimeError("Twilio voice is not configured")
    say = script.replace("&", "and").replace("<", " ").replace(">", " ")
    twiml = f"<Response><Say voice='Polly.Matthew'>{say}</Say></Response>"
    url = f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Calls.json"
    data = urllib.parse.urlencode({"To": to_phone, "From": frm, "Twiml": twiml}).encode()
    req = urllib.request.Request(url, data=data, method="POST")
    auth = urllib.request.HTTPPasswordMgrWithDefaultRealm()
    auth.add_password(None, url, sid, token)
    opener = urllib.request.build_opener(urllib.request.HTTPBasicAuthHandler(auth))
    with opener.open(req, timeout=30) as resp:
        resp.read()


def transport_ready() -> tuple[bool, bool, bool]:
    sg = bool(os.environ.get("SENDGRID_API_KEY"))
    smtp = bool(os.environ.get("SMTP_HOST") and os.environ.get("SMTP_USER") and os.environ.get("SMTP_PASS"))
    twilio = bool(os.environ.get("TWILIO_ACCOUNT_SID") and os.environ.get("TWILIO_AUTH_TOKEN"))
    return sg, smtp, twilio


def datetime_or_none(value):
    if not value:
        return None
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None


def load_state() -> dict:
    for p in recruiter_state_paths():
        if p.exists():
            return load_json(p, {"events": []})
    return {"events": []}


def save_state(state: dict) -> None:
    for p in recruiter_state_paths():
        try:
            save_json(p, state)
        except OSError:
            continue


def send_email(to_email: str, subject: str, body: str) -> str:
    sg, smtp, _ = transport_ready()
    if sg:
        send_sendgrid(to_email, subject, body, os.environ.get("SENDGRID_FROM") or UNSUB)
        return "sendgrid"
    if smtp:
        send_smtp(to_email, subject, body)
        return "smtp"
    raise RuntimeError("no mail transport")


def main() -> int:
    send_flag = os.environ.get("FACTS_MATTER_COLONY_SEND") == "1"
    suppression = load_suppression()
    leads = load_private_leads()
    state = load_state()
    events = state.get("events") or []
    sg, smtp, twilio = transport_ready()
    sent = 0
    followups = 0
    suppressed = 0
    cold = 0

    for lead in leads:
        reason = can_contact(lead, suppression)
        if reason == "suppressed":
            lead["status"] = "suppressed"
            suppressed += 1
            continue
        if reason:
            continue

        visited = bool(lead.get("visited_at"))
        emailed_at = datetime_or_none(lead.get("emailed_at"))
        followed = datetime_or_none(lead.get("followed_up_at"))
        status = lead.get("status") or "queued"

        due_first = status in {"queued", ""} and not emailed_at
        due_follow = (
            emailed_at is not None
            and not followed
            and not visited
            and now() - emailed_at >= timedelta(hours=72)
            and status != "cold"
        )

        if due_follow and not due_first:
            if send_flag and (sg or smtp):
                channel = "email"
                try:
                    if lead.get("consent_voice") is True and twilio and lead.get("phone"):
                        twilio_voice(str(lead["phone"]), fill_template(str(lead.get("address") or ""), str(lead.get("entity") or "")))
                        channel = "voice"
                    elif lead.get("consent_sms") is True and twilio and lead.get("phone"):
                        twilio_sms(str(lead["phone"]), sms_body(lead))
                        channel = "sms"
                    else:
                        send_email(str(lead["email"]), "Public records follow-up — Facts Matter", notice_body(lead, True))
                    lead["followed_up_at"] = iso()
                    lead["status"] = "followed_up"
                    lead["followup_channel"] = channel
                    followups += 1
                    events.append({"at": iso(), "id": lead.get("id"), "channel": channel, "kind": "followup"})
                except (urllib.error.URLError, OSError, RuntimeError) as exc:
                    print("followup failed", lead.get("id"), exc, file=sys.stderr)
            else:
                lead["status"] = "followup_queued"
            continue

        if followed and not visited:
            lead["status"] = "cold"
            cold += 1
            continue

        if due_first:
            if send_flag and (sg or smtp):
                try:
                    send_email(
                        str(lead["email"]),
                        "Public records — Facts Matter",
                        notice_body(lead, False),
                    )
                    lead["emailed_at"] = iso()
                    lead["status"] = "emailed"
                    lead["channel"] = "email"
                    sent += 1
                    events.append({"at": iso(), "id": lead.get("id"), "channel": "email", "kind": "first"})
                except (urllib.error.URLError, OSError, RuntimeError) as exc:
                    print("send failed", lead.get("id"), exc, file=sys.stderr)
            else:
                lead["status"] = "queued"

    save_private_leads(leads)
    state["events"] = events[-400:]
    state["updated"] = iso()
    save_state(state)

    public = load_public()
    rec = public.get("recruiter") or {}
    rec["sent"] = rec.get("sent", 0) + sent
    rec["followups"] = rec.get("followups", 0) + followups
    rec["suppressed"] = suppressed
    rec["cold"] = sum(1 for L in leads if L.get("status") == "cold")
    rec["smtp_ready"] = bool(sg or smtp)
    rec["twilio_ready"] = twilio
    rec["send_armed"] = send_flag
    public["recruiter"] = rec
    public["updated"] = iso()
    save_json(PUBLIC_PATH, public)
    write_admin_desk(public, leads)
    print(f"recruit sent={sent} followups={followups} suppressed={suppressed} armed={send_flag}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
