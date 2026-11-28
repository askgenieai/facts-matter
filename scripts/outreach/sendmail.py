#!/usr/bin/env python3
"""Send one Facts Matter notice through a configured mailbox.

Uses only identities listed in senders.json. Does not register accounts.
"""
from __future__ import annotations

import os
import smtplib
from email.message import EmailMessage

from store import load, load_secrets

ENV_KEYS = ("HOST", "USER", "PASS", "PORT")


def identity_smtp(ident: dict) -> dict | None:
    ident_id = (ident.get("id") or "tips").upper()
    secrets = load_secrets()
    block = (secrets.get("identities") or {}).get(ident.get("id") or "tips") or {}
    cfg = {
        "host": os.environ.get(f"SMTP_{ident_id}_HOST") or block.get("host") or os.environ.get("SMTP_HOST"),
        "user": os.environ.get(f"SMTP_{ident_id}_USER") or block.get("user") or os.environ.get("SMTP_USER"),
        "password": os.environ.get(f"SMTP_{ident_id}_PASS") or block.get("password") or os.environ.get("SMTP_PASS"),
        "port": int(os.environ.get(f"SMTP_{ident_id}_PORT") or block.get("port") or os.environ.get("SMTP_PORT") or 587),
        "email": ident.get("email") or os.environ.get(f"SMTP_{ident_id}_EMAIL") or block.get("email"),
    }
    if cfg["host"] and cfg["user"] and cfg["password"] and cfg["email"]:
        return cfg
    return None


def ready_senders() -> list[dict]:
    senders = load("senders.json")
    ready = []
    for ident in senders.get("identities") or []:
        smtp = identity_smtp(ident)
        if smtp:
            ready.append({**ident, "smtp": smtp})
    return ready


def pick_sender(n: int) -> dict | None:
    ready = ready_senders()
    if not ready:
        return None
    return ready[n % len(ready)]


def send_notice(draft: dict, sender: dict, agent: dict) -> str:
    smtp = sender["smtp"]
    msg = EmailMessage()
    from_name = load("agents.json").get("from_name") or "Facts Matter Public Records Desk"
    reply = load("agents.json").get("reply") or sender.get("email")
    msg["From"] = f"{from_name} <{smtp['email']}>"
    msg["To"] = draft["to_email"]
    msg["Subject"] = draft["subject"]
    msg["Reply-To"] = reply
    msg["X-Facts-Matter-Agent"] = agent.get("id") or ""
    msg.set_content(draft["body"])
    with smtplib.SMTP(smtp["host"], smtp["port"], timeout=30) as client:
        client.ehlo()
        client.starttls()
        client.ehlo()
        client.login(smtp["user"], smtp["password"])
        client.send_message(msg)
    return smtp["email"]
