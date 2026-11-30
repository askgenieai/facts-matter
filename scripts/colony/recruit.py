#!/usr/bin/env python3
"""The Recruiter — one public-records notice, then one follow-up.

Sends only when FACTS_MATTER_COLONY_SEND=1 and a transport is ready.
Reddit / review / CFPB research rows are never mailed.
First-touch: email if present, else SMS with STOP. Voice waits on consent_voice.
"""
from __future__ import annotations

import json
import os
import smtplib
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta
from email.message import EmailMessage
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import budget
from common import (
    AGENTS_PATH,
    CANONICAL,
    POSTAL,
    PUBLIC_HOUSEHOLDS_PATH,
    PUBLIC_PATH,
    TEMPLATE,
    TEMPLATE_SECONDARY,
    UA,
    bump_status,
    fill_secondary,
    fill_template,
    iso,
    is_suppressed,
    load_colony_env,
    load_households_private,
    load_json,
    load_private_leads,
    load_public,
    load_suppression,
    now,
    recruiter_state_paths,
    save_households_private,
    save_json,
    save_private_leads,
    write_admin_desk,
)

UNSUB = "factsmatter.tips@gmail.com"
UNSUB_URL = CANONICAL + "unsubscribe/"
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
    phone = str(lead.get("phone") or "").strip()
    has_email = "@" in email and "REPLACE" not in email.upper()
    has_phone = len("".join(ch for ch in phone if ch.isdigit())) >= 10
    if not has_email and not has_phone:
        return "no_contact"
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
        f"Unsubscribe: {UNSUB_URL}\n"
        f"Or email {UNSUB} with the subject UNSUBSCRIBE.\n\n"
        f"{POSTAL}\n"
    )


def sms_body(lead: dict) -> str:
    addr = str(lead.get("address") or "your property")
    return (
        f"Public records may show a title defect at {addr}. Review documents at {WORKING} "
        "Automated notice from Facts Matter / B&N Digital Holdings Trust. Reply STOP to opt out."
    )


def send_sendgrid(to_email: str, subject: str, body: str, from_email: str) -> None:
    gate = budget.authorize(
        "recruiter",
        "email_api_credits",
        0.001,
        "SendGrid public-records notice",
    )
    if not gate.get("ok"):
        raise budget.BudgetBlocked(gate.get("reason") or "blocked")
    key = os.environ.get("SENDGRID_API_KEY") or ""
    payload = {
        "personalizations": [{"to": [{"email": to_email}]}],
        "from": {"email": from_email, "name": "Facts Matter / B&N Digital Holdings Trust"},
        "subject": subject,
        "content": [{"type": "text/plain", "value": body}],
        "headers": {"List-Unsubscribe": f"<mailto:{UNSUB}?subject=UNSUBSCRIBE>, <{UNSUB_URL}>"},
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
    msg["List-Unsubscribe"] = f"<mailto:{UNSUB}?subject=UNSUBSCRIBE>, <{UNSUB_URL}>"
    msg.set_content(body)
    with smtplib.SMTP(host, port, timeout=30) as client:
        client.ehlo()
        client.starttls()
        client.ehlo()
        client.login(user, password)
        client.send_message(msg)


def twilio_sms(to_phone: str, body: str) -> None:
    gate = budget.authorize(
        "recruiter",
        "sms_api_credits",
        0.08,
        "Twilio SMS public-records notice",
    )
    if not gate.get("ok"):
        raise budget.BudgetBlocked(gate.get("reason") or "blocked")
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


def telnyx_headers(key: str) -> dict:
    return {
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
        "Accept": "application/json",
        "User-Agent": UA,
    }


def telnyx_sms(to_phone: str, body: str) -> None:
    gate = budget.authorize(
        "recruiter",
        "sms_api_credits",
        0.01,
        "Telnyx SMS public-records notice",
    )
    if not gate.get("ok"):
        raise budget.BudgetBlocked(gate.get("reason") or "blocked")
    key = os.environ.get("TELNYX_API_KEY") or ""
    frm = os.environ.get("TELNYX_FROM") or ""
    if not (key and frm):
        raise RuntimeError("Telnyx SMS is not configured")
    payload = {"from": frm, "to": to_phone, "text": body}
    profile = (os.environ.get("TELNYX_MESSAGING_PROFILE_ID") or "").strip()
    if profile:
        payload["messaging_profile_id"] = profile
    req = urllib.request.Request(
        "https://api.telnyx.com/v2/messages",
        data=json.dumps(payload).encode(),
        headers=telnyx_headers(key),
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        resp.read()


def telnyx_voice(to_phone: str, script: str) -> None:
    gate = budget.authorize(
        "recruiter",
        "sms_api_credits",
        0.02,
        "Telnyx voice public-records notice",
    )
    if not gate.get("ok"):
        raise budget.BudgetBlocked(gate.get("reason") or "blocked")
    key = os.environ.get("TELNYX_API_KEY") or ""
    frm = os.environ.get("TELNYX_FROM") or ""
    texml = os.environ.get("TELNYX_TEXML_APP") or os.environ.get("TELNYX_CONNECTION_ID") or ""
    if not (key and frm and texml):
        raise RuntimeError("Telnyx voice is not configured")
    say = script.replace("&", "and").replace("<", " ").replace(">", " ")
    payload = {"From": frm, "To": to_phone, "Timeout": 25, "Say": say}
    req = urllib.request.Request(
        f"https://api.telnyx.com/v2/texml/calls/{texml}",
        data=json.dumps(payload).encode(),
        headers=telnyx_headers(key),
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        resp.read()


def quo_ready() -> bool:
    return bool(
        (os.environ.get("QUO_API_KEY") or "").strip()
        and (os.environ.get("QUO_FROM_NUMBER_ID") or os.environ.get("QUO_FROM") or "").strip()
    )


def quo_headers(key: str) -> dict:
    return {
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
        "Accept": "application/json",
        "User-Agent": UA,
    }


def quo_sms(to_phone: str, body: str) -> None:
    gate = budget.authorize(
        "recruiter",
        "sms_api_credits",
        0.01,
        "Quo SMS public-records notice",
    )
    if not gate.get("ok"):
        raise budget.BudgetBlocked(gate.get("reason") or "blocked")
    key = (os.environ.get("QUO_API_KEY") or "").strip()
    from_id = (os.environ.get("QUO_FROM_NUMBER_ID") or "").strip()
    frm = (os.environ.get("QUO_FROM") or "").strip()
    if not key or not (from_id or frm):
        raise RuntimeError("Quo SMS is not configured")
    payload = {
        "from": from_id or frm,
        "to": [to_phone],
        "content": body,
    }
    base = (os.environ.get("QUO_API_BASE") or "https://api.quo.com/v1").rstrip("/")
    last_exc: Exception | None = None
    for attempt in range(6):
        req = urllib.request.Request(
            f"{base}/messages",
            data=json.dumps(payload).encode(),
            headers=quo_headers(key),
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                resp.read()
            return
        except urllib.error.HTTPError as exc:
            last_exc = exc
            if exc.code == 429 and attempt < 5:
                time.sleep(15 * (attempt + 1))
                continue
            raise
    if last_exc:
        raise last_exc


_quo_sms_disabled = False
_telnyx_sms_disabled = False


def send_sms(to_phone: str, body: str) -> str:
    global _quo_sms_disabled, _telnyx_sms_disabled
    errors = []
    if quo_ready() and not _quo_sms_disabled:
        try:
            quo_sms(to_phone, body)
            return "quo"
        except budget.BudgetBlocked:
            raise
        except urllib.error.HTTPError as exc:
            errors.append(f"quo:{exc.code}")
            if exc.code in {401, 403}:
                _quo_sms_disabled = True
            if exc.code == 429:
                raise RuntimeError("sms failed (quo:429)") from exc
        except (urllib.error.URLError, OSError, RuntimeError) as exc:
            errors.append(f"quo:{type(exc).__name__}")
    if (not _telnyx_sms_disabled) and os.environ.get("TELNYX_API_KEY") and os.environ.get("TELNYX_FROM"):
        try:
            telnyx_sms(to_phone, body)
            return "telnyx"
        except budget.BudgetBlocked:
            raise
        except urllib.error.HTTPError as exc:
            errors.append(f"telnyx:{exc.code}")
            if exc.code in {401, 403}:
                _telnyx_sms_disabled = True
        except (urllib.error.URLError, OSError, RuntimeError) as exc:
            errors.append(f"telnyx:{type(exc).__name__}")
    token = (os.environ.get("TWILIO_AUTH_TOKEN") or "").strip()
    if os.environ.get("TWILIO_ACCOUNT_SID") and token and os.environ.get("TWILIO_FROM"):
        try:
            twilio_sms(to_phone, body)
            return "twilio"
        except budget.BudgetBlocked:
            raise
        except urllib.error.HTTPError as exc:
            errors.append(f"twilio:{exc.code}")
        except (urllib.error.URLError, OSError, RuntimeError) as exc:
            errors.append(f"twilio:{type(exc).__name__}")
    raise RuntimeError("sms failed (" + ",".join(errors or ["no transport"]) + ")")


def send_voice(to_phone: str, script: str) -> str:
    if os.environ.get("TELNYX_API_KEY") and os.environ.get("TELNYX_FROM"):
        telnyx_voice(to_phone, script)
        return "telnyx"
    twilio_voice(to_phone, script)
    return "twilio"


def twilio_voice(to_phone: str, script: str) -> None:
    gate = budget.authorize(
        "recruiter",
        "sms_api_credits",
        0.08,
        "Twilio voice public-records notice",
    )
    if not gate.get("ok"):
        raise budget.BudgetBlocked(gate.get("reason") or "blocked")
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


def email_live_armed() -> bool:
    import mailer as colony_mailer

    return colony_mailer.email_ready() and colony_mailer.email_live_armed()


def transport_ready() -> tuple[bool, bool, bool, bool, bool]:
    import mailer as colony_mailer

    sg = email_live_armed()
    smtp = bool(os.environ.get("SMTP_HOST") and os.environ.get("SMTP_USER") and os.environ.get("SMTP_PASS"))
    twilio = bool(
        (os.environ.get("TWILIO_ACCOUNT_SID") or "").strip()
        and (os.environ.get("TWILIO_AUTH_TOKEN") or "").strip()
    )
    telnyx = bool((os.environ.get("TELNYX_API_KEY") or "").strip() and (os.environ.get("TELNYX_FROM") or "").strip())
    return sg, smtp, twilio, telnyx, quo_ready()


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


def household_body(household: dict, person: dict, followup: bool = False) -> str:
    addr = str(household.get("address") or "")
    entity = str(household.get("entity") or "PMG Fund 1")
    if person.get("role") in {"homeowner", "co_owner"}:
        text = fill_template(addr, entity)
    else:
        text = fill_secondary(addr)
    head = "Following up on a public-records notice.\n\n" if followup else ""
    link = household.get("folder") or (CANONICAL + "carolcorp/#find-your-name")
    return (
        f"{head}{text}\n\n"
        f"Working archive: {link}\n\n"
        "This notice references public records only. It is not legal advice.\n\n"
        f"Unsubscribe: {UNSUB_URL}\n"
        f"Or email {UNSUB} with the subject UNSUBSCRIBE.\n\n"
        f"{POSTAL}\n"
    )


def first_phone(person: dict) -> str:
    phones = person.get("phones") or []
    if not phones:
        return ""
    row = phones[0]
    if isinstance(row, dict):
        return str(row.get("phone") or "")
    return str(row)


def operator_numbers() -> set[str]:
    raw = (os.environ.get("FACTS_MATTER_OPERATOR_SMS") or "").strip()
    if not raw:
        return set()
    digits = "".join(ch for ch in raw if ch.isdigit())
    if len(digits) == 11 and digits.startswith("1"):
        return {"+" + digits}
    if len(digits) == 10:
        return {"+1" + digits}
    return {raw}


def channel_for_person(household: dict) -> tuple[dict | None, str]:
    from find_contacts import next_channel

    ch = next_channel(household)
    if ch in {"", "done"}:
        return None, "done"
    people = household.get("people") or []
    if ch == "physical_mail":
        home = next((p for p in people if p.get("role") == "homeowner"), None)
        return home, ch
    if ch == "homeowner_email":
        p = next((x for x in people if x.get("role") == "homeowner" and x.get("emails")), None)
        return p, ch
    if ch == "co_owner_email":
        p = next((x for x in people if x.get("role") == "co_owner" and x.get("emails")), None)
        return p, ch
    if ch == "family_email":
        p = next((x for x in people if x.get("role") == "family" and x.get("emails") and x.get("adult") is not False), None)
        return p, ch
    if ch == "homeowner_sms":
        p = next((x for x in people if x.get("role") == "homeowner" and first_phone(x) and x.get("adult") is not False), None)
        return p, ch
    if ch == "co_owner_sms":
        p = next((x for x in people if x.get("role") == "co_owner" and first_phone(x) and x.get("adult") is not False), None)
        return p, ch
    if ch == "family_sms":
        p = next((x for x in people if x.get("role") == "family" and first_phone(x) and x.get("adult") is not False), None)
        return p, ch
    soc_map = {
        "facebook_dm": "facebook",
        "linkedin_dm": "linkedin",
        "instagram_dm": "instagram",
        "nextdoor_dm": "nextdoor",
        "employer": "linkedin",
    }
    key = soc_map.get(ch)
    for p in people:
        if p.get("adult") is False:
            continue
        if ch == "employer" and p.get("employer"):
            return p, ch
        if key and (p.get("social") or {}).get(key):
            return p, ch
    return None, ch


def recruit_households(send_flag: bool, suppression: dict, events: list, sg: bool, smtp: bool, sms_ready: bool) -> dict:
    from find_contacts import next_channel, public_row, summarize, write_mail

    data = load_households_private()
    households = data.get("households") or []
    sent = 0
    queued = 0
    skipped = 0
    for h in households:
        if h.get("status") in {"DELIVERED", "ENGAGED", "ACTIVE"}:
            continue
        person, ch = channel_for_person(h)
        if not person or ch == "done":
            skipped += 1
            continue
        probe = {
            "email": (person.get("emails") or [{}])[0].get("email") if person.get("emails") else "",
            "phone": first_phone(person),
            "url": (person.get("social") or {}).get("facebook") or h.get("folder"),
        }
        if is_suppressed(probe, suppression) or person.get("adult") is False:
            if send_flag:
                person.setdefault("attempts", []).append({"channel": ch, "at": iso(), "status": "suppressed"})
            skipped += 1
            continue
        draft = household_body(h, person, False)
        subject, bank_body = composed_notice(
            "homeowner_first_contact",
            name=str(person.get("name") or ""),
            address=str(h.get("address") or ""),
            entity=str(h.get("entity") or ""),
            folder=str(h.get("folder") or ""),
        )
        attempt = {"channel": ch, "at": iso(), "status": "composed", "to": person.get("name")}
        consume = False
        if ch.endswith("_email") and person.get("emails"):
            if send_flag and (sg or smtp):
                attempt["to"] = person["emails"][0]["email"]
                try:
                    send_email(person["emails"][0]["email"], subject, bank_body)
                    attempt["status"] = "sent"
                    h["status"] = bump_status(h.get("status"), "CONTACTED")
                    sent += 1
                    consume = True
                except (urllib.error.URLError, OSError, RuntimeError) as exc:
                    attempt["status"] = "bounce"
                    attempt["error"] = type(exc).__name__
                    consume = True
                    print("household send failed", h.get("id"), type(exc).__name__, file=sys.stderr)
            elif send_flag and sms_ready and first_phone(person) and first_phone(person) not in operator_numbers():
                phone = first_phone(person)
                try:
                    via = send_sms(phone, sms_body({"address": h.get("address")}))
                    attempt["channel"] = "homeowner_sms"
                    attempt["status"] = "sent"
                    attempt["via"] = via
                    h["status"] = bump_status(h.get("status"), "CONTACTED")
                    sent += 1
                    consume = True
                except (urllib.error.URLError, OSError, RuntimeError) as exc:
                    attempt["channel"] = "homeowner_sms"
                    attempt["status"] = "bounce"
                    attempt["error"] = type(exc).__name__
                    consume = True
                    print("household sms failed", h.get("id"), type(exc).__name__, file=sys.stderr)
            else:
                queued += 1
                attempt["status"] = "queued"
        elif ch.endswith("_sms"):
            phone = first_phone(person)
            if not phone or phone in operator_numbers():
                skipped += 1
                continue
            if send_flag and sms_ready:
                try:
                    via = send_sms(phone, sms_body({"address": h.get("address")}))
                    attempt["status"] = "sent"
                    attempt["via"] = via
                    h["status"] = bump_status(h.get("status"), "CONTACTED")
                    sent += 1
                    consume = True
                except (urllib.error.URLError, OSError, RuntimeError) as exc:
                    attempt["status"] = "bounce"
                    attempt["error"] = type(exc).__name__
                    consume = True
                    print("household sms failed", h.get("id"), type(exc).__name__, file=sys.stderr)
            else:
                queued += 1
                attempt["status"] = "queued"
        elif ch == "physical_mail":
            write_mail(h)
            attempt["status"] = "mail_queued"
            attempt["path"] = h.get("mail_path")
            queued += 1
            if send_flag:
                consume = True
        else:
            attempt["status"] = "draft_human"
            attempt["profile"] = (person.get("social") or {}).get(ch.replace("_dm", "")) or person.get("employer")
            queued += 1
            if send_flag:
                consume = True
        if consume:
            person.setdefault("attempts", []).append(attempt)
            events.append(
                {
                    "at": iso(),
                    "id": h.get("id"),
                    "channel": ch,
                    "kind": "household",
                    "status": attempt["status"],
                    "person": person.get("name"),
                }
            )
        h["next_channel"] = next_channel(h)
    summary = summarize(households)
    save_households_private({"households": households, "summary": summary})
    save_json(PUBLIC_HOUSEHOLDS_PATH, {"updated": iso(), "summary": summary, "households": [public_row(h) for h in households]})
    return {"sent": sent, "queued": queued, "skipped": skipped, "summary": summary}


def composed_notice(kind: str, *, name: str = "", address: str = "", entity: str = "", folder: str = "") -> tuple[str, str]:
    import mailer as colony_mailer

    return colony_mailer.render(
        kind,
        name=name or "there",
        address=address,
        entity=entity,
        folder=folder or (CANONICAL + "carolcorp/#find-your-name"),
    )


def send_email(to_email: str, subject: str, body: str) -> str:
    import mailer as colony_mailer

    sg, smtp, _, _, _ = transport_ready()
    if sg:
        try:
            return colony_mailer.send_notice(to_email, subject, body)
        except budget.BudgetBlocked:
            if not smtp:
                raise
    if smtp:
        send_smtp(to_email, subject, body)
        return "smtp"
    raise RuntimeError("no mail transport")


def main() -> int:
    load_colony_env()
    send_flag = os.environ.get("FACTS_MATTER_COLONY_SEND") == "1"
    suppression = load_suppression()
    leads = load_private_leads()
    state = load_state()
    events = state.get("events") or []
    sg, smtp, twilio, telnyx, quo = transport_ready()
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
                    if lead.get("consent_voice") is True and (telnyx or twilio) and lead.get("phone"):
                        send_voice(str(lead["phone"]), fill_template(str(lead.get("address") or ""), str(lead.get("entity") or "")))
                        channel = "voice"
                    elif lead.get("consent_sms") is True and (quo or telnyx or twilio) and lead.get("phone"):
                        send_sms(str(lead["phone"]), sms_body(lead))
                        channel = "sms"
                    else:
                        subj, body = composed_notice(
                            "homeowner_followup",
                            name=str(lead.get("name") or ""),
                            address=str(lead.get("address") or ""),
                            entity=str(lead.get("entity") or ""),
                            folder=str(lead.get("url") or lead.get("folder") or ""),
                        )
                        send_email(str(lead["email"]), subj, body)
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
            email = str(lead.get("email") or "")
            email_ok = "@" in email and "REPLACE" not in email.upper()
            phone = str(lead.get("phone") or "").strip()
            if send_flag:
                try:
                    if email_ok and (sg or smtp):
                        subj, body = composed_notice(
                            "homeowner_first_contact",
                            name=str(lead.get("name") or ""),
                            address=str(lead.get("address") or ""),
                            entity=str(lead.get("entity") or ""),
                            folder=str(lead.get("url") or lead.get("folder") or ""),
                        )
                        send_email(email, subj, body)
                        lead["emailed_at"] = iso()
                        lead["status"] = "emailed"
                        lead["channel"] = "email"
                        sent += 1
                        events.append({"at": iso(), "id": lead.get("id"), "channel": "email", "kind": "first"})
                    elif phone and (quo or telnyx or twilio):
                        via = send_sms(phone, sms_body(lead))
                        lead["texted_at"] = iso()
                        lead["emailed_at"] = iso()
                        lead["status"] = "texted"
                        lead["channel"] = "sms"
                        lead["sms_via"] = via
                        sent += 1
                        events.append({"at": iso(), "id": lead.get("id"), "channel": "sms", "kind": "first"})
                    else:
                        lead["status"] = "queued"
                except (urllib.error.URLError, OSError, RuntimeError) as exc:
                    print("send failed", lead.get("id"), type(exc).__name__, file=sys.stderr)
            else:
                lead["status"] = "queued"

    save_private_leads(leads)
    hh = recruit_households(send_flag, suppression, events, sg, smtp, bool(quo or telnyx or twilio))
    state["events"] = events[-400:]
    state["updated"] = iso()
    save_state(state)

    import mailer as colony_mailer

    public = load_public()
    rec = public.get("recruiter") or {}
    rec["sent"] = rec.get("sent", 0) + sent
    rec["followups"] = rec.get("followups", 0) + followups
    rec["suppressed"] = suppressed
    rec["cold"] = sum(1 for L in leads if L.get("status") == "cold")
    rec["smtp_ready"] = bool(sg or smtp)
    rec["twilio_ready"] = twilio
    rec["telnyx_ready"] = telnyx
    rec["quo_ready"] = quo
    rec["send_armed"] = send_flag
    rec["email_wired"] = colony_mailer.email_ready()
    rec["email_live"] = bool(sg)
    rec["channels"] = {
        "email": bool(sg or smtp),
        "text": bool(quo or telnyx or (twilio and (os.environ.get("TWILIO_FROM") or "").strip())),
        "voice": bool(
            (
                (os.environ.get("TELNYX_API_KEY") or "").strip()
                and (os.environ.get("TELNYX_FROM") or "").strip()
                and ((os.environ.get("TELNYX_TEXML_APP") or os.environ.get("TELNYX_CONNECTION_ID") or "").strip())
            )
            or (twilio and ((os.environ.get("TWILIO_VOICE_FROM") or os.environ.get("TWILIO_FROM") or "").strip()))
        ),
    }
    rec["household_queued"] = hh.get("queued") or 0
    rec["household_sent"] = rec.get("household_sent", 0) + (hh.get("sent") or 0)
    rec["channels_active"] = ["TEXT (Quo)"] if rec["channels"].get("text") else []
    pending = []
    if rec["channels"].get("email"):
        rec["channels_active"].append("EMAIL (Twilio Email)")
    elif rec.get("email_wired"):
        pending.append("EMAIL (Twilio Email wired — live send gated)")
    else:
        pending.append("EMAIL (not wired)")
    if not rec["channels"].get("voice"):
        pending.append("VOICE (Twilio not wired)")
    rec["channels_pending"] = pending
    public["recruiter"] = rec
    public["households"] = hh.get("summary") or public.get("households") or {}
    public["updated"] = iso()
    save_json(PUBLIC_PATH, public)
    write_admin_desk(public, leads)
    print(
        f"recruit sent={sent} followups={followups} suppressed={suppressed} armed={send_flag} "
        f"households queued={hh.get('queued')} sent={hh.get('sent')}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
