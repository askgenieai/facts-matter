#!/usr/bin/env python3
"""Facts Matter email bank + send path.

Uses the existing Salis Roofing Twilio Email API (comms.twilio.com/v1/Emails).
Falls back to SendGrid v3 if SENDGRID_API_KEY is set.

Does not create Gmail accounts. Sender rotation is email-senders.json.
Live send still requires FACTS_MATTER_COLONY_SEND=1 at the recruiter.
"""
from __future__ import annotations

import argparse
import base64
import html as html_lib
import json
import os
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import budget
from common import CANONICAL, UA, load_colony_env, load_json, save_json

ROOT = Path(__file__).resolve().parents[2]
TEMPLATES = ROOT / "content" / "colony" / "email-templates"
SENDERS_PATH = ROOT / "content" / "colony" / "email-senders.json"
UNSUB = "factsmatter.tips@gmail.com"
UNSUB_URL = CANONICAL + "unsubscribe/"
FROM_NAME = "Facts Matter / B&N Digital Holdings Trust"
POSTAL = "Facts Matter / B&N Digital Holdings Trust\n10018 Church Road\nDallas, TX 75238"
URL_RE = re.compile(r"(https?://[^\s<]+)")
SMOKE_TO = "patrickbradspam@gmail.com"
TWILIO_EMAILS = "https://comms.twilio.com/v1/Emails"


def default_senders() -> dict:
    return {
        "from_name": FROM_NAME,
        "reply_to": UNSUB,
        "unsub": UNSUB,
        "unsub_url": UNSUB_URL,
        "site": CANONICAL,
        "note": "Add and verify these inside Twilio Email / SendGrid. Do not create Gmail accounts for rotation. Domain auth on factsmatterproject.org unlocks the @org addresses.",
        "identities": [
            {
                "id": "tips_gmail",
                "email": "factsmatter.tips@gmail.com",
                "status": "configured_from",
                "label": "Existing tips mailbox",
            },
            {
                "id": "tips_org",
                "email": "tips@factsmatterproject.org",
                "status": "pending_domain",
                "label": "Org tips",
            },
            {
                "id": "alert_org",
                "email": "alert@factsmatterproject.org",
                "status": "pending_domain",
                "label": "Org alert",
            },
            {
                "id": "info_org",
                "email": "info@factsmatterproject.org",
                "status": "pending_domain",
                "label": "Org info",
            },
            {
                "id": "evidence_org",
                "email": "evidence@factsmatterproject.org",
                "status": "pending_domain",
                "label": "Org evidence",
            },
        ],
    }


def senders() -> dict:
    data = load_json(SENDERS_PATH, {})
    if not data.get("identities"):
        data = default_senders()
        save_json(SENDERS_PATH, data)
    return data


def pick_from() -> str:
    twilio_from = (os.environ.get("TWILIO_EMAIL_FROM") or "").strip()
    if twilio_email_ready() and twilio_from:
        return twilio_from
    bank = senders()
    ready = [
        row.get("email")
        for row in (bank.get("identities") or [])
        if row.get("email") and row.get("status") in {"verified", "domain"}
    ]
    if ready:
        return ready[0]
    return (os.environ.get("SENDGRID_FROM") or "").strip() or UNSUB


def twilio_email_ready() -> bool:
    return bool(
        (os.environ.get("TWILIO_API_KEY") or "").strip()
        and (os.environ.get("TWILIO_API_SECRET") or "").strip()
    )


def sendgrid_ready() -> bool:
    return bool((os.environ.get("SENDGRID_API_KEY") or "").strip())


def email_ready() -> bool:
    return twilio_email_ready() or sendgrid_ready()


def email_live_armed() -> bool:
    """Household/lead live send. Separate from FACTS_MATTER_COLONY_SEND (SMS)."""
    return os.environ.get("FACTS_MATTER_COLONY_EMAIL") == "1"


def unsub_url() -> str:
    bank = senders()
    return str(bank.get("unsub_url") or UNSUB_URL)


def list_unsubscribe_value() -> str:
    return f"<mailto:{UNSUB}?subject=UNSUBSCRIBE>, <{unsub_url()}>"


def ensure_unsub_footer(body: str) -> str:
    """CAN-SPAM / SendGrid: every body carries a clickable unsubscribe URL."""
    text = body or ""
    url = unsub_url()
    if url in text:
        return text
    return text.rstrip() + f"\n\nUnsubscribe: {url}\n"


def text_to_html(body: str) -> str:
    paras = []
    for block in (body or "").split("\n\n"):
        line = html_lib.escape(block).replace("\n", "<br>\n")
        line = URL_RE.sub(r'<a href="\1">\1</a>', line)
        paras.append(f"<p>{line}</p>")
    inner = "\n".join(paras) if paras else "<p></p>"
    return f"<html><body>{inner}</body></html>"


def list_templates() -> list[str]:
    if not TEMPLATES.exists():
        return []
    return sorted(p.stem for p in TEMPLATES.glob("*.txt"))


def load_template(name: str) -> tuple[str, str]:
    stem = name.replace(".txt", "")
    path = TEMPLATES / f"{stem}.txt"
    if not path.exists():
        raise FileNotFoundError(f"missing template {path}")
    raw = path.read_text()
    subject = ""
    body_lines = []
    for i, line in enumerate(raw.splitlines()):
        if i == 0 and line.upper().startswith("SUBJECT:"):
            subject = line.split(":", 1)[1].strip()
            continue
        body_lines.append(line)
    body = "\n".join(body_lines).strip() + "\n"
    return subject, body


def fill(text: str, **fields: str) -> str:
    bank = senders()
    values = {
        "name": "there",
        "address": "the recorded property",
        "entity": "a named entity on the chain",
        "folder": CANONICAL + "carolcorp/#find-your-name",
        "site": bank.get("site") or CANONICAL,
        "unsub": bank.get("unsub") or UNSUB,
        "unsub_url": bank.get("unsub_url") or UNSUB_URL,
        "postal": POSTAL,
    }
    values.update({k: (v or values.get(k, "")) for k, v in fields.items()})
    out = text
    for key, val in values.items():
        out = out.replace("{{" + key + "}}", str(val))
    return out


def render(template: str, **fields: str) -> tuple[str, str]:
    subject, body = load_template(template)
    return fill(subject, **fields), fill(body, **fields)


def _twilio_basic() -> str:
    key = os.environ.get("TWILIO_API_KEY") or ""
    secret = os.environ.get("TWILIO_API_SECRET") or ""
    token = base64.b64encode(f"{key}:{secret}".encode()).decode()
    return f"Basic {token}"


def send_twilio_email(to_email: str, subject: str, body: str, from_email: str) -> dict:
    gate = budget.authorize(
        "recruiter",
        "email_api_credits",
        0.001,
        "Twilio Email public-records notice",
    )
    if not gate.get("ok"):
        raise budget.BudgetBlocked(gate.get("reason") or "blocked")
    payload = {
        "from": {"address": from_email, "name": FROM_NAME},
        "to": [{"address": to_email}],
        "content": {
            "subject": subject,
            "html": text_to_html(body),
            "text": body,
            "headers": {"List-Unsubscribe": list_unsubscribe_value()},
        },
    }
    req = urllib.request.Request(
        TWILIO_EMAILS,
        data=json.dumps(payload).encode(),
        headers={
            "Authorization": _twilio_basic(),
            "Content-Type": "application/json",
            "Accept": "application/json",
            "User-Agent": UA,
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            raw = resp.read().decode("utf-8", "replace")
            headers = {k.lower(): v for k, v in resp.headers.items()}
            if raw.strip():
                try:
                    data = json.loads(raw)
                except json.JSONDecodeError:
                    data = {"id": raw.strip().strip('"')}
            else:
                data = {"http": resp.status}
            if isinstance(data, str):
                data = {"id": data}
            if isinstance(data, dict):
                loc = headers.get("location") or headers.get("x-comms-operation") or ""
                if loc and not _id_from_twilio(data):
                    data["id"] = loc.rstrip("/").split("/")[-1]
            return data
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "replace")[:500]
        raise RuntimeError(f"Twilio Email HTTP {exc.code}: {detail}") from exc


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
        "from": {"email": from_email, "name": FROM_NAME},
        "subject": subject,
        "content": [
            {"type": "text/plain", "value": body},
            {"type": "text/html", "value": text_to_html(body)},
        ],
        "headers": {"List-Unsubscribe": list_unsubscribe_value()},
    }
    req = urllib.request.Request(
        "https://api.sendgrid.com/v3/mail/send",
        data=json.dumps(payload).encode(),
        headers={
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
            "User-Agent": UA,
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        resp.read()


def _id_from_twilio(raw) -> str:
    if isinstance(raw, str):
        return raw.strip().strip('"')
    if not isinstance(raw, dict):
        return ""
    for key in ("sid", "id", "comms_operation", "operation_id"):
        val = raw.get(key)
        if val:
            return str(val)
    for val in raw.values():
        if isinstance(val, str) and val.startswith("comms_operation"):
            return val
    op = raw.get("operation") or raw.get("comms_operation_sid") or ""
    return str(op)


def send_notice_result(
    to_email: str, subject: str, body: str, from_email: str | None = None
) -> dict:
    frm = from_email or pick_from()
    body = ensure_unsub_footer(body)
    if twilio_email_ready():
        raw = send_twilio_email(to_email, subject, body, frm)
        return {
            "via": "twilio_email",
            "from": frm,
            "id": _id_from_twilio(raw) if isinstance(raw, dict) else "",
            "raw": raw if isinstance(raw, dict) else {"http": raw},
        }
    if sendgrid_ready():
        send_sendgrid(to_email, subject, body, frm)
        return {"via": "sendgrid", "from": frm, "id": "", "raw": {}}
    raise RuntimeError("no mail transport: set TWILIO_API_KEY+TWILIO_API_SECRET or SENDGRID_API_KEY")


def send_notice(to_email: str, subject: str, body: str, from_email: str | None = None) -> str:
    return send_notice_result(to_email, subject, body, from_email)["via"]


def fetch_twilio_email(op_id: str) -> dict:
    op_id = (op_id or "").strip()
    if not op_id:
        return {}
    req = urllib.request.Request(
        f"{TWILIO_EMAILS}/{op_id}",
        headers={
            "Authorization": _twilio_basic(),
            "Accept": "application/json",
            "User-Agent": UA,
        },
        method="GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            raw = resp.read().decode("utf-8", "replace")
            return json.loads(raw) if raw.strip() else {"http": resp.status}
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "replace")[:400]
        raise RuntimeError(f"Twilio Email GET HTTP {exc.code}: {detail}") from exc


def twilio_email_recipients(row: dict) -> list[str]:
    out = []
    for item in row.get("to") or []:
        if isinstance(item, str):
            addr = item
        elif isinstance(item, dict):
            addr = item.get("address") or item.get("email") or ""
        else:
            addr = ""
        addr = str(addr).strip().lower()
        if addr:
            out.append(addr)
    return out


def list_twilio_emails(page_size: int = 100, limit: int = 500) -> list[dict]:
    """Recent Twilio Email records. Do not print recipient addresses."""
    if not twilio_email_ready():
        return []
    out: list[dict] = []
    url = f"{TWILIO_EMAILS}?pageSize={int(page_size)}"
    while url and len(out) < limit:
        req = urllib.request.Request(
            url,
            headers={
                "Authorization": _twilio_basic(),
                "Accept": "application/json",
                "User-Agent": UA,
            },
            method="GET",
        )
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                raw = resp.read().decode("utf-8", "replace")
                data = json.loads(raw) if raw.strip() else {}
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", "replace")[:300]
            raise RuntimeError(f"Twilio Email LIST HTTP {exc.code}: {detail}") from exc
        batch = data.get("emails") or data.get("data") or []
        if not isinstance(batch, list):
            break
        out.extend(batch)
        paging = data.get("pagination") or data.get("meta") or {}
        nxt = paging.get("next") or paging.get("next_page_url") or data.get("next")
        if isinstance(nxt, str) and nxt.startswith("http"):
            url = nxt
        elif isinstance(nxt, str) and nxt.startswith("/"):
            url = "https://comms.twilio.com/v1" + nxt
        else:
            url = ""
        if not batch:
            break
    return out[:limit]


def main() -> int:
    load_colony_env()
    parser = argparse.ArgumentParser(description="Facts Matter email bank")
    parser.add_argument("--list", action="store_true")
    parser.add_argument("--render", metavar="TEMPLATE")
    parser.add_argument("--smoke", action="store_true", help="One test to the Twilio account mailbox only")
    parser.add_argument("--address", default="")
    parser.add_argument("--entity", default="")
    parser.add_argument("--name", default="")
    parser.add_argument("--folder", default="")
    args = parser.parse_args()
    if args.list:
        print("ready", email_ready(), "twilio", twilio_email_ready(), "sendgrid", sendgrid_ready())
        print("live_email", email_live_armed())
        print("from", pick_from())
        print("templates", ", ".join(list_templates()))
        return 0
    if args.render:
        subject, body = render(
            args.render,
            name=args.name or "there",
            address=args.address,
            entity=args.entity,
            folder=args.folder,
        )
        print("SUBJECT:", subject)
        print()
        print(body, end="")
        return 0
    if args.smoke:
        dest = SMOKE_TO
        frm = pick_from()
        if dest.lower() != SMOKE_TO:
            print("smoke refused: destination is not the account mailbox", file=sys.stderr)
            return 2
        if not email_ready():
            print("smoke refused: no mail transport", file=sys.stderr)
            return 2
        if not frm.endswith("@factsmatterproject.org"):
            print("smoke refused: from is not the authenticated org domain", file=sys.stderr)
            return 2
        subject = "Facts Matter mailer smoke test"
        body = (
            "This is a one-message wiring test from the Facts Matter recruiter mailer.\n"
            "No homeowner list was used.\n\n"
            f"{POSTAL}\n"
        )
        via = send_notice(dest, subject, body, frm)
        print("smoke", via, "from org domain to account mailbox")
        return 0
    parser.print_help()
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
