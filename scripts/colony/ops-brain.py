#!/usr/bin/env python3
"""Facts Matter operations brain.

Gemini 2.5 Flash plans copy. Delivery is the existing Salis Roofing Twilio Email
API (SendGrid product inside Twilio). Crawl4AI scrapes. Quo texts the operator.

Household email (296) stays gated on FACTS_MATTER_COLONY_EMAIL=1.
Entity / regulator email and scraping run on this process.

Schedule: GitHub Actions `.github/workflows/ops-brain.yml` (cloud, Mac asleep is fine).
Local LaunchAgent `com.factsmatter.ops-brain` is retired so jobs do not double-send.
"""
from __future__ import annotations

import argparse
import fcntl
import hashlib
import json
import logging
import os
import re
import sys
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import ensure_hunter_python

ensure_hunter_python()

from common import (  # noqa: E402
    CANONICAL,
    COLONY,
    PUBLIC_PATH,
    UA,
    WAR_ROOM_COLONY,
    iso,
    load_colony_env,
    load_households_private,
    load_json,
    load_public,
    save_json,
)
import hunt  # noqa: E402
import mailer  # noqa: E402
import recruit  # noqa: E402
from crawl_engine import crawl_one  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
TARGETS_PATH = COLONY / "ops-targets.json"
TZ = ZoneInfo("America/Chicago")
OPERATOR_FALLBACK = "+12144994272"
HOUSEHOLD_CAP = 100
OPS_SLOTS = {2, 8, 14, 20}
CHECKIN_HOURS = {8, 20}
WARMUP_DEFAULT = ((1, 10), (2, 20), (4, 40), (6, 80), (8, 100))
GEMINI_MODELS = (
    "gemini-3.5-flash-lite",
    "gemini-3.8-flash",
    "gemini-flash-latest",
    "gemini-2.5-flash",
    "gemini-2.5-flash-lite",
)
GEMINI_SYS = (
    "You are the Facts Matter operations brain. Public records only. "
    "Not legal advice. Not a Rule 408 communication. Do not invent instrument "
    "numbers, emails, phone numbers, or facts. Do not mention skip-traced data. "
    "Do not use the words loan, lender, or borrower. Keep the unsubscribe URL. "
    "Return JSON only with keys subject and body."
)
EMAIL_RE = re.compile(r"[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}", re.I)
PREF_LOCAL = (
    "press",
    "media",
    "communications",
    "info",
    "information",
    "contact",
    "complaints",
    "complaint",
    "legal",
    "compliance",
    "tips",
    "news",
)

log = logging.getLogger("ops-brain")


def resolve_state_path() -> Path:
    override = (os.environ.get("OPS_BRAIN_STATE") or "").strip()
    if override:
        return Path(override)
    if os.environ.get("GITHUB_ACTIONS") == "true":
        return COLONY / "ops-brain-state.json"
    if WAR_ROOM_COLONY.exists():
        return WAR_ROOM_COLONY / "ops-brain-state.json"
    return COLONY / "ops-brain-state.json"


def resolve_lock_path() -> Path:
    if os.environ.get("GITHUB_ACTIONS") == "true":
        return Path("/tmp/ops-brain.lock")
    return WAR_ROOM_COLONY / "ops-brain.lock"


def resolve_log_path() -> Path:
    if os.environ.get("GITHUB_ACTIONS") == "true":
        return Path("/tmp/ops-brain.log")
    return WAR_ROOM_COLONY / "ops-brain.log"


def setup_logging() -> None:
    handlers: list[logging.Handler] = [logging.StreamHandler(sys.stdout)]
    if os.environ.get("GITHUB_ACTIONS") != "true":
        try:
            WAR_ROOM_COLONY.mkdir(parents=True, exist_ok=True)
            log_path = resolve_log_path()
            log_path.touch(exist_ok=True)
            os.chmod(log_path, 0o600)
            handlers.append(logging.FileHandler(log_path))
        except OSError:
            pass
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
        handlers=handlers,
        force=True,
    )


def now_ct() -> datetime:
    return datetime.now(TZ)


def default_state() -> dict:
    return {
        "updated": iso(),
        "gemini_model": "",
        "household": {"queued": [], "sent": [], "followups": []},
        "entity": {},
        "messages": [],
        "alerts": [],
        "last": {},
        "scrape": {},
        "reports": [],
    }


def load_state() -> dict:
    data = load_json(resolve_state_path(), default_state())
    for key, val in default_state().items():
        data.setdefault(key, val)
    data.setdefault("household", {}).setdefault("warmup_started", "")
    return data


def household_key(hid: str, email: str) -> str:
    digest = hashlib.sha256(f"{hid}:{(email or '').strip().lower()}".encode()).hexdigest()[:16]
    return f"hh:{digest}"


def sanitize_state(state: dict) -> dict:
    """Never persist raw household emails in a committable state file."""
    for row in state.get("messages") or []:
        if row.get("kind") != "household":
            continue
        row["to"] = ""
        key = str(row.get("key") or "")
        if "@" in key:
            parts = key.split(":", 2)
            hid = parts[1] if len(parts) > 1 else ""
            email = parts[2] if len(parts) > 2 else key
            row["key"] = household_key(hid, email)
    return state


def save_state(state: dict) -> None:
    state["updated"] = iso()
    sanitize_state(state)
    path = resolve_state_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    save_json(path, state)
    if os.environ.get("GITHUB_ACTIONS") != "true":
        try:
            os.chmod(path, 0o600)
        except OSError:
            pass


def ops_slot_due() -> bool:
    if os.environ.get("OPS_BRAIN_FORCE") == "1":
        return True
    if os.environ.get("GITHUB_ACTIONS") != "true":
        return True
    return now_ct().hour in OPS_SLOTS


def household_daily_cap(state: dict) -> int:
    """Warm-up ramp: 10 day 1, 20 day 2, then double every 2 days, ceiling 100."""
    book = targets()
    ceiling = int(book.get("household_daily_cap") or HOUSEHOLD_CAP)
    table = book.get("household_warmup") or [
        {"from_day": day, "cap": cap} for day, cap in WARMUP_DEFAULT
    ]
    started = str((state.get("household") or {}).get("warmup_started") or "").strip()
    if not started:
        first = 10
        if table:
            try:
                first = int(table[0].get("cap") or 10)
            except (TypeError, ValueError):
                first = 10
        return min(ceiling, HOUSEHOLD_CAP, first)
    try:
        if "T" in started:
            start = datetime.fromisoformat(started.replace("Z", "+00:00")).astimezone(TZ)
            start_day = start.date()
        else:
            start_day = datetime.strptime(started[:10], "%Y-%m-%d").date()
    except ValueError:
        start_day = now_ct().date()
    day = (now_ct().date() - start_day).days + 1
    if day < 1:
        day = 1
    cap = 10
    rows = sorted(table, key=lambda r: int(r.get("from_day") or 1))
    for row in rows:
        try:
            if day >= int(row.get("from_day") or 1):
                cap = int(row.get("cap") or cap)
        except (TypeError, ValueError):
            continue
    return min(ceiling, HOUSEHOLD_CAP, cap)


def warmup_day(state: dict) -> int:
    started = str((state.get("household") or {}).get("warmup_started") or "").strip()
    if not started:
        return 0
    try:
        if "T" in started:
            start_day = datetime.fromisoformat(started.replace("Z", "+00:00")).astimezone(TZ).date()
        else:
            start_day = datetime.strptime(started[:10], "%Y-%m-%d").date()
    except ValueError:
        return 1
    return max(1, (now_ct().date() - start_day).days + 1)


def targets() -> dict:
    return load_json(TARGETS_PATH, {"entities": []})


def operator_phone() -> str:
    raw = (os.environ.get("FACTS_MATTER_OPERATOR_SMS") or "").strip() or OPERATOR_FALLBACK
    digits = "".join(ch for ch in raw if ch.isdigit())
    if len(digits) == 11 and digits.startswith("1"):
        return "+" + digits
    if len(digits) == 10:
        return "+1" + digits
    return raw if raw.startswith("+") else OPERATOR_FALLBACK


def gemini_key() -> str:
    return (os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY") or "").strip()


def gemini_generate(prompt: str, state: dict) -> str:
    key = gemini_key()
    if not key:
        raise RuntimeError("GEMINI_API_KEY empty")
    models = []
    cached = (state.get("gemini_model") or "").strip()
    if cached:
        models.append(cached)
    models.extend([m for m in GEMINI_MODELS if m not in models])
    last_err = "no model"
    for model in models:
        url = (
            "https://generativelanguage.googleapis.com/v1beta/models/"
            + urllib.parse.quote(model, safe=".-")
            + ":generateContent?key="
            + urllib.parse.quote(key)
        )
        payload = {
            "system_instruction": {"parts": [{"text": GEMINI_SYS}]},
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {"temperature": 0.2, "maxOutputTokens": 1200},
        }
        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode(),
            headers={"Content-Type": "application/json", "User-Agent": UA, "Accept": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=45) as resp:
                raw = json.loads(resp.read().decode("utf-8", "replace"))
        except urllib.error.HTTPError as exc:
            last_err = f"{model} HTTP {exc.code}"
            continue
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, OSError) as exc:
            last_err = f"{model} {type(exc).__name__}"
            continue
        texts = []
        for cand in raw.get("candidates") or []:
            content = cand.get("content") or {}
            for part in content.get("parts") or []:
                if part.get("text"):
                    texts.append(part["text"])
        out = "\n".join(texts).strip()
        if out:
            state["gemini_model"] = model
            return out
        last_err = f"{model} empty"
    raise RuntimeError(last_err)


def gemini_draft(subject: str, body: str, context: str, state: dict) -> tuple[str, str]:
    if not gemini_key():
        return subject, body
    prompt = (
        "Rewrite this public-records email. Keep the facts, the URL, and the "
        "unsubscribe URL. Do not add new claims.\n\n"
        f"Context: {context}\n\n"
        f"SUBJECT: {subject}\n\n{body}\n"
    )
    try:
        raw = gemini_generate(prompt, state)
    except Exception as exc:  # noqa: BLE001
        log.warning("gemini draft skipped: %s", exc)
        return subject, body
    text = raw.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?", "", text).strip()
        text = re.sub(r"```$", "", text).strip()
    try:
        data = json.loads(text)
        sub = str(data.get("subject") or subject).strip() or subject
        bod = str(data.get("body") or body).strip() or body
        return sub, bod
    except json.JSONDecodeError:
        return subject, body


def contact_bank_counts() -> dict:
    data = load_households_private()
    emails: set[str] = set()
    phones: set[str] = set()
    households = data.get("households") or []
    for h in households:
        for person in h.get("people") or []:
            for row in person.get("emails") or []:
                val = row.get("email") if isinstance(row, dict) else row
                if val:
                    emails.add(str(val).strip().lower())
            for row in person.get("phones") or []:
                val = row.get("phone") if isinstance(row, dict) else row
                digits = "".join(ch for ch in str(val or "") if ch.isdigit())
                if len(digits) >= 10:
                    phones.add(digits[-10:])
    return {
        "households": len(households),
        "emails": len(emails),
        "phones": len(phones),
    }


def household_rows() -> list[dict]:
    """Private contact rows. Never print addresses."""
    out = []
    for h in (load_households_private().get("households") or []):
        hid = h.get("id") or ""
        addr = h.get("address") or "the recorded property"
        entity = h.get("entity") or "PMG Fund 1"
        folder = h.get("folder") or (CANONICAL + "carolcorp/#find-your-name")
        for person in h.get("people") or []:
            name = person.get("name") or person.get("full_name") or "there"
            role = person.get("role") or ""
            for row in person.get("emails") or []:
                email = row.get("email") if isinstance(row, dict) else row
                email = str(email or "").strip()
                if not email or "@" not in email:
                    continue
                out.append(
                    {
                        "household_id": hid,
                        "name": name,
                        "role": role,
                        "address": addr,
                        "entity": entity,
                        "folder": folder,
                        "email": email,
                    }
                )
    return out


def already_sent(state: dict, kind: str, key: str, step: str) -> bool:
    for row in state.get("messages") or []:
        if row.get("kind") == kind and row.get("key") == key and row.get("step") == step:
            if row.get("status") in {"sent", "delivered"}:
                return True
    return False


def record_message(state: dict, row: dict) -> None:
    state.setdefault("messages", []).append(row)
    state["messages"] = state["messages"][-2000:]


def send_email(to_email: str, subject: str, body: str, state: dict, meta: dict) -> dict:
    body = mailer.ensure_unsub_footer(body)
    result = {
        "at": iso(),
        "to": "" if meta.get("kind") == "household" else to_email,
        "subject": subject,
        "status": "failed",
        "via": "",
        "id": "",
        **meta,
    }
    try:
        sent = mailer.send_notice_result(to_email, subject, body)
        result["via"] = sent.get("via") or ""
        result["id"] = sent.get("id") or ""
        result["status"] = "sent"
        raw = sent.get("raw") or {}
        if isinstance(raw, dict):
            result["provider_status"] = raw.get("status") or raw.get("state") or ""
    except Exception as exc:  # noqa: BLE001
        result["status"] = "failed"
        result["error"] = str(exc)[:300]
        log.error("email fail %s %s", meta.get("key"), exc)
    record_message(state, result)
    return result


def sms_operator(body: str) -> str:
    dest = operator_phone()
    try:
        via = recruit.send_sms(dest, body)
        log.info("operator sms via %s", via)
        return via
    except Exception as exc:  # noqa: BLE001
        log.error("operator sms failed: %s", exc)
        return f"fail:{exc}"


def extract_official_emails(text: str, domains: list[str]) -> list[str]:
    found = []
    want = {d.lower().lstrip("@") for d in domains if d}
    for email in EMAIL_RE.findall(text or ""):
        e = email.strip(".,;<>()[]").lower()
        host = e.split("@")[-1]
        if host not in want:
            continue
        local = e.split("@")[0]
        if any(local.startswith(p) or local == p for p in PREF_LOCAL):
            found.append(e)
    # de-dupe, preferred first
    out = []
    for e in found:
        if e not in out:
            out.append(e)
    return out[:2]


def discover_entity_inboxes(ent: dict) -> list[str]:
    urls = [u for u in (ent.get("site_urls") or []) if u][:3]
    domains = ent.get("email_domains") or []
    found: list[str] = []
    for url in urls:
        try:
            page = crawl_one(url)
        except Exception as exc:  # noqa: BLE001
            log.warning("entity crawl %s: %s", url, exc)
            continue
        blob = (page.get("markdown") or "") + " " + (page.get("title") or "")
        found.extend(extract_official_emails(blob, domains))
    out = []
    for e in found:
        if e not in out:
            out.append(e)
    return out[:1]


def render_template(template: str, **fields: str) -> tuple[str, str]:
    return mailer.render(template, **fields)


def entity_step_due(rec: dict, step: str, now: datetime) -> bool:
    if rec.get(step):
        return False
    started = rec.get("started_at")
    if not started:
        return step == "day1"
    try:
        start = datetime.fromisoformat(str(started).replace("Z", "+00:00"))
    except ValueError:
        return step == "day1"
    age = (now.astimezone(timezone.utc) - start.astimezone(timezone.utc)).total_seconds()
    if step == "day1":
        return True
    if step == "day7":
        return age >= 7 * 86400 and bool(rec.get("day1"))
    if step == "day14":
        return age >= 14 * 86400 and bool(rec.get("day1"))
    return False


def run_entity(state: dict) -> dict:
    book = targets()
    now = datetime.now(timezone.utc)
    summary = {"sent": 0, "failed": 0, "skipped": 0, "steps": []}
    if os.environ.get("FACTS_MATTER_OPS_ENTITY_SEND") == "0":
        summary["skipped"] = 1
        summary["reason"] = "FACTS_MATTER_OPS_ENTITY_SEND=0"
        return summary
    if not mailer.email_ready():
        summary["reason"] = "no mail transport"
        return summary

    for ent in book.get("entities") or []:
        eid = ent.get("id") or ""
        name = ent.get("name") or eid
        folder = ent.get("folder") or CANONICAL
        rec = (state.get("entity") or {}).setdefault(eid, {})
        if not rec.get("started_at"):
            rec["started_at"] = iso()

        inboxes = list(rec.get("entity_inboxes") or [])
        if not inboxes:
            inboxes = discover_entity_inboxes(ent)
            rec["entity_inboxes"] = inboxes

        steps = []
        if entity_step_due(rec, "day1", now):
            steps.append("day1")
        if entity_step_due(rec, "day7", now):
            steps.append("day7")
        if entity_step_due(rec, "day14", now):
            steps.append("day14")

        for step in steps:
            template = {"day1": "entity_day1", "day7": "entity_day7", "day14": "entity_day14"}[step]
            # Entity inboxes get the day template. Regulators get the tip on day 1 and day 14.
            entity_dest = inboxes if step in {"day1", "day7", "day14"} else []
            for dest in entity_dest:
                key = f"{eid}:entity:{dest.lower()}:{step}"
                if already_sent(state, "entity", key, step):
                    continue
                subject, body = render_template(
                    template, name=name, entity=name, folder=folder, address=""
                )
                subject, body = gemini_draft(subject, body, f"{step} to named entity {name}", state)
                row = send_email(
                    dest,
                    subject,
                    body,
                    state,
                    {"kind": "entity", "key": key, "step": step, "entity": eid, "org": name},
                )
                if row["status"] == "sent":
                    summary["sent"] += 1
                else:
                    summary["failed"] += 1
                time.sleep(1.1)

            if step in {"day1", "day14"}:
                for reg in ent.get("regulators") or []:
                    dest = str(reg.get("email") or "").strip()
                    org = reg.get("org") or dest
                    if not dest:
                        continue
                    key = f"{eid}:reg:{dest.lower()}:{step}"
                    if already_sent(state, "regulator", key, step):
                        continue
                    subject, body = render_template(
                        "regulator_tip",
                        name=org,
                        entity=name,
                        folder=folder,
                        address="",
                    )
                    if step == "day14":
                        subject = f"Regulators notified — public record on {name}"
                    subject, body = gemini_draft(
                        subject, body, f"{step} regulator tip {org} re {name}", state
                    )
                    row = send_email(
                        dest,
                        subject,
                        body,
                        state,
                        {
                            "kind": "regulator",
                            "key": key,
                            "step": step,
                            "entity": eid,
                            "org": org,
                        },
                    )
                    if row["status"] == "sent":
                        summary["sent"] += 1
                    else:
                        summary["failed"] += 1
                    time.sleep(1.1)
            rec[step] = iso()
            summary["steps"].append(f"{eid}:{step}")

        state.setdefault("entity", {})[eid] = rec
    return summary


def run_household(state: dict) -> dict:
    """Queue household mail. Send only when FACTS_MATTER_COLONY_EMAIL=1."""
    summary = {"queued": 0, "sent": 0, "gated": True, "followups_queued": 0}
    rows = household_rows()
    summary["bank"] = contact_bank_counts()
    live = mailer.email_live_armed() and mailer.email_ready()
    summary["gated"] = not live
    cap = household_daily_cap(state)
    summary["cap"] = cap
    summary["warmup_day"] = warmup_day(state)
    sent_today = 0
    today = now_ct().strftime("%Y-%m-%d")
    for row in state.get("messages") or []:
        if row.get("kind") == "household" and str(row.get("at") or "").startswith(today) and row.get("status") == "sent":
            sent_today += 1

    follow_after = timedelta(hours=int((targets().get("household_followup_hours") or 48)))
    now = datetime.now(timezone.utc)

    for rec in rows:
        email = rec["email"]
        key = household_key(rec["household_id"], email)
        first = next(
            (
                m
                for m in state.get("messages") or []
                if m.get("kind") == "household" and m.get("key") == key and m.get("step") == "first"
            ),
            None,
        )
        step = "first"
        template = "homeowner_first_contact"
        if first and first.get("status") == "sent":
            opened = str(first.get("opened") or "").lower() in {"1", "true", "yes", "opened"}
            try:
                sent_at = datetime.fromisoformat(str(first.get("at") or "").replace("Z", "+00:00"))
            except ValueError:
                sent_at = now
            if (not opened) and (now - sent_at) >= follow_after:
                if already_sent(state, "household", key, "followup"):
                    continue
                step = "followup"
                template = "homeowner_followup"
            else:
                continue
        elif already_sent(state, "household", key, "first"):
            continue

        subject, body = render_template(
            template,
            name=rec["name"],
            address=rec["address"],
            entity=rec["entity"],
            folder=rec["folder"],
        )
        if not live:
            summary["queued"] += 1
            if step == "followup":
                summary["followups_queued"] += 1
            continue
        if sent_today >= cap:
            summary["queued"] += 1
            continue
        hh = state.setdefault("household", {})
        if not hh.get("warmup_started"):
            hh["warmup_started"] = today
            summary["warmup_day"] = 1
        subject, body = gemini_draft(subject, body, "household public-records notice", state)
        row = send_email(
            email,
            subject,
            body,
            state,
            {"kind": "household", "key": key, "step": step, "household_id": rec["household_id"]},
        )
        if row["status"] == "sent":
            summary["sent"] += 1
            sent_today += 1
        time.sleep(0.4)
    return summary


def run_scrape() -> dict:
    sources = targets().get("scrape_sources") or [
        "pmg_site",
        "pmg_domain",
        "courtlistener",
        "pacer",
        "county_clerks",
    ]
    argv = ["--all"]
    for src in sources:
        argv.extend(["--source", src])
    hunt.main(argv)
    public = load_public()
    scan = (public.get("scans") or [{}])[0] if public.get("scans") else {}
    notes = scan.get("notes") or {}
    hits = int(scan.get("hits") or 0)
    changed = []
    pmg_note = str(notes.get("pmg_site") or "").lower()
    if "post-notice" in pmg_note or (
        "content change" in pmg_note and "no content change" not in pmg_note
    ):
        changed.append("pmg_site")
    domain_note = str(notes.get("pmg_domain") or "").lower()
    if "change" in domain_note and "no change" not in domain_note and "infra" not in domain_note:
        changed.append("pmg_domain")
    for src in ("courtlistener", "pacer", "county_clerks"):
        note = str(notes.get(src) or "").lower()
        src_hits = int((scan.get("sources") or {}).get(src) or 0)
        if "not due" in note:
            continue
        if src_hits > 0:
            changed.append(src)
    return {
        "at": scan.get("at") or iso(),
        "hits": hits,
        "ran": scan.get("ran") or sources,
        "notes": notes,
        "changed": changed,
        "sources": scan.get("sources") or {},
    }


def apply_twilio_status(row: dict, data: dict) -> None:
    status = str(data.get("status") or "").upper()
    if status:
        row["provider_status"] = status
    if not row.get("id") and data.get("id"):
        row["id"] = str(data.get("id"))
    if status in {"DELIVERED", "COMPLETED"}:
        row["delivered"] = True
        row["status"] = "sent"
    if status in {"UNDELIVERED", "BOUNCED", "FAILED", "REJECTED"}:
        row["bounced"] = True
    stats = data.get("statistics") or data.get("stats") or {}
    if isinstance(stats, dict):
        if stats.get("delivered") or data.get("delivered"):
            row["delivered"] = True
        if stats.get("bounced") or data.get("bounced"):
            row["bounced"] = True
        if stats.get("opened") or data.get("opened"):
            row["opened"] = True
        if stats.get("clicked") or data.get("clicked"):
            row["clicked"] = True


def poll_statuses(state: dict) -> dict:
    updated = 0
    backfilled = 0
    if not mailer.twilio_email_ready():
        return {"updated": 0, "backfilled": 0}
    listed: list[dict] = []
    try:
        listed = mailer.list_twilio_emails()
    except Exception as exc:  # noqa: BLE001
        log.warning("twilio email list: %s", exc)
    by_id = {str(item.get("id") or ""): item for item in listed if item.get("id")}
    used_ids = {
        str(row.get("id"))
        for row in (state.get("messages") or [])
        if row.get("via") == "twilio_email" and row.get("id")
    }

    def closest(dest: str, at: str) -> dict | None:
        want = dest.strip().lower()
        if not want:
            return None
        cands = []
        for item in listed:
            iid = str(item.get("id") or "")
            if not iid or iid in used_ids:
                continue
            recips = mailer.twilio_email_recipients(item)
            if want not in recips:
                continue
            cands.append(item)
        if not cands:
            return None
        try:
            target = datetime.fromisoformat(str(at or "").replace("Z", "+00:00"))
        except ValueError:
            return cands[0]
        def age(item: dict) -> float:
            try:
                created = datetime.fromisoformat(str(item.get("createdAt") or "").replace("Z", "+00:00"))
            except ValueError:
                return 10**9
            return abs((created - target).total_seconds())
        return min(cands, key=age)

    for row in state.get("messages") or []:
        if row.get("via") != "twilio_email":
            continue
        data = None
        if row.get("id") and row["id"] in by_id:
            data = by_id[row["id"]]
        elif row.get("id"):
            if row.get("provider_status") in {"DELIVERED", "COMPLETED", "FAILED", "UNDELIVERED", "BOUNCED"}:
                continue
            try:
                data = mailer.fetch_twilio_email(row["id"])
                time.sleep(0.15)
            except Exception as exc:  # noqa: BLE001
                log.warning("status poll %s: %s", str(row.get("id"))[-8:], exc)
                continue
        else:
            dest = str(row.get("to") or "")
            if row.get("kind") == "household":
                continue
            match = closest(dest, str(row.get("at") or ""))
            if not match:
                continue
            data = match
            backfilled += 1
        if not data:
            continue
        before = (
            row.get("id"),
            row.get("provider_status"),
            row.get("delivered"),
            row.get("bounced"),
            row.get("opened"),
            row.get("clicked"),
        )
        apply_twilio_status(row, data)
        if row.get("id"):
            used_ids.add(str(row["id"]))
        after = (
            row.get("id"),
            row.get("provider_status"),
            row.get("delivered"),
            row.get("bounced"),
            row.get("opened"),
            row.get("clicked"),
        )
        if after != before:
            updated += 1
    return {"updated": updated, "backfilled": backfilled, "listed": len(listed)}


def traffic_snapshot() -> dict:
    log_path = COLONY / "traffic-log.json"
    data = load_json(log_path, {})
    samples = data.get("samples") or []
    last = samples[-1] if samples else {}
    return {
        "unique_visitors": last.get("unique_visitors") or data.get("unique_visitors") or 0,
        "unique_last_hour": last.get("unique_last_hour") or 0,
        "today_pageviews": last.get("today_pageviews") or 0,
        "incoming_traffic": bool(data.get("incoming_traffic") or last.get("incoming_traffic")),
        "updated": data.get("updated") or last.get("at"),
    }


def message_counts(state: dict, since_hours: int | None = 24) -> dict:
    cutoff = None
    if since_hours is not None:
        cutoff = datetime.now(timezone.utc) - timedelta(hours=since_hours)
    counts = {
        "sent": 0,
        "failed": 0,
        "queued_gated": 0,
        "bounced": 0,
        "opened": 0,
        "clicked": 0,
        "delivered": 0,
        "entity": 0,
        "regulator": 0,
        "household": 0,
    }
    for row in state.get("messages") or []:
        try:
            at = datetime.fromisoformat(str(row.get("at") or "").replace("Z", "+00:00"))
        except ValueError:
            at = None
        if cutoff and at and at < cutoff:
            continue
        st = row.get("status")
        if st == "sent":
            counts["sent"] += 1
        elif st == "failed":
            counts["failed"] += 1
        elif st == "queued_gated":
            counts["queued_gated"] += 1
        if row.get("bounced"):
            counts["bounced"] += 1
        if row.get("opened"):
            counts["opened"] += 1
        if row.get("clicked"):
            counts["clicked"] += 1
        if row.get("delivered"):
            counts["delivered"] += 1
        kind = row.get("kind")
        if kind in counts:
            counts[kind] += 1
    return counts


def run_inbound(state: dict) -> dict:
    """Immediate homeowner-reply and court-filing flags. Dedup in supervisor-state."""
    try:
        import supervisor as sup
    except Exception as exc:  # noqa: BLE001
        return {"failed": True, "error": str(exc)[:200]}
    try:
        watch = sup.watch_once(sms_flags=True)
        inbound = watch.get("inbound") or {}
        court = watch.get("court") or {}
        return {
            "inbound_matched": inbound.get("matched") or 0,
            "inbound_new": inbound.get("new") or 0,
            "court_new": court.get("new") or 0,
            "pmg": (watch.get("sites") or {}).get("pmg") or "",
            "brain_ok": bool((watch.get("brain") or {}).get("ok")),
        }
    except Exception as exc:  # noqa: BLE001
        log.exception("supervisor watch failed")
        return {"failed": True, "error": str(exc)[:200]}


def run_report(state: dict, scrape: dict, force: bool = False) -> dict:
    """8am and 8pm CT operator check-in. Morning also stamps report_day for the 9:10 watchdog."""
    hour = now_ct().hour
    today = now_ct().strftime("%Y-%m-%d")
    last = state.setdefault("last", {})
    if hour == 8:
        slot = "morning"
    elif hour == 20:
        slot = "evening"
    elif force:
        slot = "evening" if hour >= 14 else "morning"
    else:
        return {"skipped": True, "reason": f"hour {hour}"}
    stamp_key = "checkin_morning" if slot == "morning" else "checkin_evening"
    if not force and last.get(stamp_key) == today:
        return {"skipped": True, "reason": f"{slot} already sent"}
    if not force and slot == "morning" and last.get("report_day") == today:
        return {"skipped": True, "reason": "already sent today"}

    watch: dict = {}
    try:
        import supervisor as sup

        watch = sup.watch_once(sms_flags=True)
        body = sup.checkin_body(
            watch,
            slot,
            mail=message_counts(state, 24),
            traffic=traffic_snapshot(),
        )
    except Exception as exc:  # noqa: BLE001
        log.exception("check-in watch failed")
        mail = message_counts(state, 24)
        traffic = traffic_snapshot()
        changed = scrape.get("changed") or (state.get("scrape") or {}).get("changed") or []
        court = [c for c in changed if c in {"courtlistener", "pacer", "county_clerks"}]
        site = [c for c in changed if c.startswith("pmg")]
        label = "8am" if slot == "morning" else "8pm"
        body = (
            f"FACTS MATTER {label}: "
            f"brain WARN ({str(exc)[:40]}). "
            f"email sent {mail['sent']} del {mail['delivered']} bounce {mail['bounced']} opens n/a. "
            f"visitors {traffic['unique_visitors']} hr {traffic['unique_last_hour']} pv {traffic['today_pageviews']}. "
            f"site {('CHANGE '+','.join(site)) if site else 'no PMG change'}. "
            f"court {('NEW '+','.join(court)) if court else 'no new filings'}."
        )
    via = sms_operator(body[:450])
    row = {"at": iso(), "via": via, "text": body, "slot": slot}
    state.setdefault("reports", []).append(row)
    state["reports"] = state["reports"][-60:]
    if str(via).startswith("fail"):
        return {"sent": False, "via": via, "slot": slot, "watch": {k: watch.get(k) for k in ("inbound", "court") if watch}}
    last[stamp_key] = today
    if slot == "morning":
        last["report_day"] = today
    return {"sent": True, "via": via, "slot": slot}


def run_watchdog(state: dict) -> dict:
    """If the 8am or 8pm CT check-in never went out, text Brad."""
    hour = now_ct().hour
    today = now_ct().strftime("%Y-%m-%d")
    last = state.setdefault("last", {})
    if 9 <= hour <= 10:
        if last.get("report_day") == today or last.get("checkin_morning") == today:
            return {"skipped": True, "reason": "morning sent"}
        if last.get("watchdog_day") == today:
            return {"skipped": True, "reason": "already alerted"}
        via = sms_operator(
            "FACTS MATTER ALERT: 8am check-in missed 9am CT. Something broke. Check GitHub Actions ops-brain."
        )
        last["watchdog_day"] = today
        state.setdefault("alerts", []).append(
            {"at": iso(), "key": f"watchdog:{today}", "via": via, "kind": "missed_report"}
        )
        state["alerts"] = state["alerts"][-100:]
        return {"sent": True, "via": via, "slot": "morning"}
    if 21 <= hour <= 22:
        if last.get("checkin_evening") == today:
            return {"skipped": True, "reason": "evening sent"}
        if last.get("watchdog_evening") == today:
            return {"skipped": True, "reason": "already alerted"}
        via = sms_operator(
            "FACTS MATTER ALERT: 8pm check-in missed 9pm CT. Something broke. Check GitHub Actions ops-brain."
        )
        last["watchdog_evening"] = today
        state.setdefault("alerts", []).append(
            {"at": iso(), "key": f"watchdog-evening:{today}", "via": via, "kind": "missed_evening"}
        )
        state["alerts"] = state["alerts"][-100:]
        return {"sent": True, "via": via, "slot": "evening"}
    return {"skipped": True, "reason": f"hour {hour}"}


def alert_changes(state: dict, scrape: dict) -> dict:
    changed = scrape.get("changed") or []
    if not changed:
        return {"sent": False}
    key = iso()[:13] + "|" + ",".join(sorted(changed))
    if any(a.get("key") == key for a in (state.get("alerts") or [])):
        return {"sent": False, "reason": "dup"}
    notes = scrape.get("notes") or {}
    bits = []
    for src in changed:
        note = str(notes.get(src) or "").strip()
        bits.append(f"{src}: {note[:70]}" if note else src)
    body = "FACTS MATTER ALERT: " + "; ".join(bits)
    via = sms_operator(body[:300])
    state.setdefault("alerts", []).append({"at": iso(), "key": key, "via": via, "changed": changed})
    state["alerts"] = state["alerts"][-100:]
    return {"sent": True, "via": via, "changed": changed}


def update_public(state: dict, scrape: dict, entity_sum: dict, hh_sum: dict) -> None:
    public = load_public()
    prev = public.get("ops_brain") or {}
    mail = message_counts(state, None)
    queued = prev.get("household_queued")
    if hh_sum:
        bank_emails = int((hh_sum.get("bank") or {}).get("emails") or 0)
        if bank_emails or hh_sum.get("sent") or mailer.email_live_armed():
            queued = hh_sum.get("queued")
    public["ops_brain"] = {
        "live": True,
        "updated": iso(),
        "schedule": "github-actions",
        "model": state.get("gemini_model") or ("gemini-2.5-flash" if gemini_key() else "templates"),
        "gemini_keyed": bool(gemini_key()),
        "mail": "twilio_email" if mailer.twilio_email_ready() else ("sendgrid" if mailer.sendgrid_ready() else "none"),
        "scrape_engine": "Crawl4AI",
        "household_email_gated": not mailer.email_live_armed(),
        "household_daily_cap": household_daily_cap(state),
        "household_warmup_day": warmup_day(state),
        "household_queued": queued if queued is not None else 0,
        "entity_sent": mail["entity"],
        "regulator_sent": mail["regulator"],
        "delivered": mail["delivered"],
        "bounced": mail["bounced"],
        "opened": mail["opened"],
        "clicked": mail["clicked"],
        "last_scrape": scrape.get("at") or prev.get("last_scrape"),
        "scrape_hits": scrape.get("hits") if scrape else prev.get("scrape_hits") or 0,
        "changed": scrape.get("changed") if scrape else prev.get("changed") or [],
        "checkin": "8am+8pm CT",
        "watch": "15min inbound+court",
    }
    public["updated"] = iso()
    save_json(PUBLIC_PATH, public)


def acquire_lock():
    path = resolve_lock_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    fh = open(path, "a+")
    try:
        fcntl.flock(fh.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        fh.close()
        return None
    fh.seek(0)
    fh.truncate()
    fh.write(str(os.getpid()))
    fh.flush()
    return fh


def parse_args(argv: list[str] | None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Facts Matter ops brain")
    p.add_argument("--once", action="store_true", help="Run due jobs once and exit")
    p.add_argument("--job", action="append", dest="jobs", help="scrape, entity, household, inbound, report, poll, watchdog, all")
    p.add_argument("--force-report", action="store_true")
    p.add_argument("--probe-gemini", action="store_true")
    return p.parse_args(argv)


def probe_gemini(state: dict) -> int:
    if not gemini_key():
        print("gemini_keyed false")
        return 2
    try:
        text = gemini_generate('Return JSON {"subject":"ok","body":"ok"}', state)
        save_state(state)
        print("gemini_ok", state.get("gemini_model"), "chars", len(text))
        return 0
    except Exception as exc:  # noqa: BLE001
        print("gemini_fail", exc)
        return 2


def main(argv: list[str] | None = None) -> int:
    setup_logging()
    load_colony_env()
    ensure_hunter_python()
    load_colony_env()
    args = parse_args(sys.argv[1:] if argv is None else argv)
    state = load_state()
    if args.probe_gemini:
        return probe_gemini(state)

    lock = acquire_lock()
    if lock is None:
        log.info("ops-brain already running")
        return 0
    jobs = args.jobs or ["all"]
    if "all" in jobs:
        jobs = ["scrape", "poll", "entity", "household", "inbound", "report", "watchdog"]
    summary: dict = {"at": iso(), "jobs": jobs, "slot": ops_slot_due()}
    try:
        scrape = state.get("scrape") or {}
        slot = ops_slot_due()
        if "scrape" in jobs:
            if slot:
                log.info("scrape start")
                try:
                    scrape = run_scrape()
                    state["scrape"] = scrape
                    state.setdefault("last", {})["scrape"] = iso()
                    summary["scrape"] = {k: scrape.get(k) for k in ("hits", "changed", "ran")}
                    alert = alert_changes(state, scrape)
                    summary["alert"] = alert
                except Exception as exc:  # noqa: BLE001
                    log.exception("scrape failed")
                    summary["scrape"] = {"failed": True, "error": str(exc)[:300]}
                    scrape = state.get("scrape") or {}
            else:
                summary["scrape"] = {"skipped": True, "reason": "off-slot"}
        if "poll" in jobs:
            summary["poll"] = poll_statuses(state)
        entity_sum: dict = {}
        if "entity" in jobs:
            if slot:
                log.info("entity start")
                entity_sum = run_entity(state)
                state.setdefault("last", {})["entity"] = iso()
                summary["entity"] = entity_sum
            else:
                summary["entity"] = {"skipped": True, "reason": "off-slot"}
        hh_sum: dict = {}
        if "household" in jobs:
            if slot:
                log.info("household start (gated=%s)", not mailer.email_live_armed())
                hh_sum = run_household(state)
                state.setdefault("last", {})["household"] = iso()
                summary["household"] = {
                    k: hh_sum.get(k)
                    for k in ("queued", "sent", "gated", "followups_queued", "cap", "warmup_day")
                }
                if hh_sum.get("bank"):
                    summary["household_bank"] = hh_sum["bank"]
            else:
                summary["household"] = {"skipped": True, "reason": "off-slot"}
        if "inbound" in jobs:
            summary["inbound"] = run_inbound(state)
        if "report" in jobs:
            summary["report"] = run_report(state, scrape, force=args.force_report)
        if "watchdog" in jobs:
            summary["watchdog"] = run_watchdog(state)
        update_public(state, scrape, entity_sum, hh_sum)
        save_state(state)
        log.info("ops-brain done %s", json.dumps(summary)[:1200])
        print(json.dumps(summary, indent=2)[:4000])
        return 0
    except Exception:
        log.exception("ops-brain crash")
        traceback.print_exc()
        save_state(state)
        return 1
    finally:
        try:
            fcntl.flock(lock.fileno(), fcntl.LOCK_UN)
            lock.close()
        except Exception:
            pass


if __name__ == "__main__":
    raise SystemExit(main())
