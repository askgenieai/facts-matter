#!/usr/bin/env python3
"""JSON store for the Facts Matter public-records desk."""
from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CONTENT = ROOT / "content" / "outreach"
DATA = ROOT / "data" / "outreach"
SECRETS = ROOT / ".outreach-secrets.json"


def briefs_dir() -> Path:
    mac = Path("/Users/brad/WAR_ROOM/FACTS_MATTER_BRIEFS")
    if mac.parent.exists():
        return mac
    path = ROOT / "data" / "outreach" / "briefs"
    path.mkdir(parents=True, exist_ok=True)
    return path


def now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def load(name: str) -> dict:
    path = CONTENT / name
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf-8"))


def save(name: str, payload: dict) -> None:
    CONTENT.mkdir(parents=True, exist_ok=True)
    DATA.mkdir(parents=True, exist_ok=True)
    text = json.dumps(payload, indent=2, ensure_ascii=False) + "\n"
    (CONTENT / name).write_text(text, encoding="utf-8")
    if name == "state.json":
        (DATA / name).write_text(text, encoding="utf-8")
    elif name == "log.json":
        public = {
            "sends": [
                {k: v for k, v in row.items() if k != "email"}
                for row in (payload.get("sends") or [])
            ]
        }
        (DATA / name).write_text(
            json.dumps(public, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
        )


def load_secrets() -> dict:
    if not SECRETS.exists():
        return {}
    try:
        return json.loads(SECRETS.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return {}


def contacts_for(agent_id: str) -> list[dict]:
    rows = load("contacts.json").get("contacts") or []
    return [c for c in rows if agent_id in (c.get("agents") or [])]


def email_key(value: str) -> str:
    return (value or "").strip().lower()
