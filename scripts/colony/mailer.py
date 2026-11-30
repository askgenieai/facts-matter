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
FROM_NAME = "Facts Matter / B&N Digital Holdings Trust"
POSTAL = "Facts Matter / B&N Digital Holdings Trust\n10018 Church Road\nDallas, TX 75238"
SMOKE_TO = "patrickbradspam@gmail.com"
TWILIO_EMAILS = "https://comms.twilio.com/v1/Emails"


def default_senders() -> dict:
    return {
        "from_name": FROM_NAME,
        "reply_to": UNSUB,
        "unsub": UNSUB,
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


def text_to_html(body: str) -> str:
    paras = []
    for block in (body or "").split("\n\n"):
        line = html_lib.escape(block).replace("\n", "<br>\n")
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
            "headers": {"List-Unsubscribe": f"<mailto:{UNSUB}?subject=UNSUBSCRIBE>"},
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
            return json.loads(raw) if raw.strip() else {"http": resp.status}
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
        "content": [{"type": "text/plain", "value": body}],
        "headers": {"List-Unsubscribe": f"<mailto:{UNSUB}?subject=UNSUBSCRIBE>"},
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


def send_notice(to_email: str, subject: str, body: str, from_email: str | None = None) -> str:
    frm = from_email or pick_from()
    if twilio_email_ready():
        send_twilio_email(to_email, subject, body, frm)
        return "twilio_email"
    if sendgrid_ready():
        send_sendgrid(to_email, subject, body, frm)
        return "sendgrid"
    raise RuntimeError("no mail transport: set TWILIO_API_KEY+TWILIO_API_SECRET or SENDGRID_API_KEY")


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
