#!/usr/bin/env python3
"""Run one desk cycle: scan, compose, maybe send, write dashboard state."""
from __future__ import annotations

import argparse
import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from brief import build_brief  # noqa: E402
from compose import letter, queue_for  # noqa: E402
from scan import scan  # noqa: E402
from sendmail import pick_sender, ready_senders, send_notice  # noqa: E402
from store import load, now_iso, save  # noqa: E402


def parse_when(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None


def hours_stale(value: str | None, hours: float) -> bool:
    when = parse_when(value)
    if when is None:
        return True
    return datetime.now(timezone.utc) - when >= timedelta(hours=hours)


def public_draft(draft: dict) -> dict:
    return {
        "to_org": draft.get("to_org") or "",
        "to_role": draft.get("to_role") or "",
        "subject": draft.get("subject") or "",
        "body": draft.get("body") or "",
        "url": draft.get("url") or "",
    }


def named_queue(agent_id: str, limit: int = 6) -> list[dict]:
    """Master-target desks first (portal rows included), then remaining email desks."""
    out: list[dict] = []
    seen: set[str] = set()
    for t in load("master-targets.json").get("targets") or []:
        if agent_id not in (t.get("agents") or []):
            continue
        name = (t.get("name") or "").strip()
        org = (t.get("org") or "").strip()
        if name and org and name.lower() == org.lower():
            label = name
        else:
            label = " — ".join(p for p in (name, org) if p)
        key = label.lower()
        if not label or key in seen:
            continue
        out.append({"org": label, "channel": t.get("channel") or "portal"})
        seen.add(key)
        if org:
            seen.add(org.lower())
        if len(out) >= limit:
            return out
    for item in queue_for(agent_id, limit=limit):
        org = (item.get("org") or "").strip()
        if not org or org.lower() in seen:
            continue
        out.append(item)
        seen.add(org.lower())
        if len(out) >= limit:
            break
    return out


def count_sends(log: dict, agent_id: str) -> int:
    return sum(1 for row in (log.get("sends") or []) if row.get("agent") == agent_id)


def last_send(log: dict, agent_id: str) -> str | None:
    rows = [row for row in (log.get("sends") or []) if row.get("agent") == agent_id]
    if not rows:
        return None
    return rows[-1].get("at")


def build_state(active_id: str, drafts: dict[str, dict], sending_id: str | None = None) -> dict:
    spec = load("agents.json")
    log = load("log.json")
    agents = []
    for agent in spec.get("agents") or []:
        aid = agent["id"]
        q = named_queue(aid, limit=6)
        draft = drafts.get(aid)
        if not draft:
            emailed = queue_for(aid, limit=1)
            if emailed:
                draft = letter(agent, emailed[0])
        status = "idle"
        if aid == sending_id:
            status = "sending"
        elif aid == active_id:
            status = "composing"
        target = {}
        if draft:
            target = {"org": draft.get("to_org") or ""}
        elif q:
            target = {"org": q[0].get("org") or ""}
        agents.append(
            {
                "id": aid,
                "name": agent["name"],
                "short": agent.get("short") or agent["name"],
                "url": agent.get("url") or "",
                "status": status,
                "target": target,
                "queue": [{"org": item.get("org") or ""} for item in q[:3]],
                "last_sent": last_send(log, aid),
                "sent_count": count_sends(log, aid),
                "draft": public_draft(draft) if draft else None,
            }
        )
    return {
        "updated": now_iso(),
        "active_id": active_id,
        "smtp_ready": bool(ready_senders()),
        "cadence_hours": spec.get("cadence_hours") or 8,
        "agents": agents,
    }


def rotate_active(spec: dict, state: dict) -> str:
    order = [a["id"] for a in spec.get("agents") or []]
    if not order:
        return ""
    current = state.get("active_id")
    if current not in order:
        return order[0]
    return order[(order.index(current) + 1) % len(order)]


def maybe_send(agent: dict, draft: dict, log: dict) -> dict | None:
    sender = pick_sender(len(log.get("sends") or []))
    if not sender:
        return None
    from_addr = send_notice(draft, sender, agent)
    row = {
        "at": now_iso(),
        "agent": agent["id"],
        "org": draft.get("to_org"),
        "role": draft.get("to_role"),
        "email": draft.get("to_email"),
        "subject": draft.get("subject"),
        "url": draft.get("url"),
        "from": from_addr,
    }
    log.setdefault("sends", []).append(row)
    save("log.json", log)
    return row


def main() -> int:
    parser = argparse.ArgumentParser(description="Facts Matter public-records desk")
    parser.add_argument("--scan", action="store_true")
    parser.add_argument("--compose", action="store_true")
    parser.add_argument("--send", action="store_true", help="Send if SMTP is configured and an agent is due")
    parser.add_argument("--brief", action="store_true")
    parser.add_argument("--force-send", action="store_true", help="Send the active draft even if cadence is not due")
    args = parser.parse_args()
    do_all = not (args.scan or args.compose or args.send or args.brief)

    spec = load("agents.json")
    state = load("state.json") or {}
    log = load("log.json") or {"sends": []}
    hours = float(spec.get("cadence_hours") or 8)

    scan_result = None
    if args.scan or do_all:
        scan_result = scan()

    drafts: dict[str, dict] = {}
    for agent in spec.get("agents") or []:
        q = queue_for(agent["id"], limit=1)
        if q:
            drafts[agent["id"]] = letter(agent, q[0])

    active_id = rotate_active(spec, state)
    sending_id = None
    sent_row = None
    want_send = args.send or args.force_send or do_all
    auto = os.environ.get("FACTS_MATTER_SEND", "").strip() in {"1", "true", "yes"}
    if want_send and (auto or args.send or args.force_send):
        agent = next((a for a in spec.get("agents") or [] if a["id"] == active_id), None)
        draft = drafts.get(active_id)
        due = args.force_send or hours_stale(last_send(log, active_id), hours)
        if agent and draft and due:
            try:
                sent_row = maybe_send(agent, draft, log)
                if sent_row:
                    sending_id = active_id
            except Exception as exc:
                state_error = {"send_error": str(exc), "at": now_iso()}
                print("send failed:", exc, file=sys.stderr)
                save("state.json", {**build_state(active_id, drafts), **state_error})
                if args.brief or do_all:
                    print(build_brief())
                return 1

    new_state = build_state(active_id, drafts, sending_id)
    if scan_result is not None:
        new_state["last_scan"] = scan_result
    save("state.json", new_state)

    if args.brief or do_all:
        path = build_brief()
        print(path)

    print(
        f"active={active_id} smtp={bool(ready_senders())} "
        f"sent={'yes' if sent_row else 'no'} scan_added={(scan_result or {}).get('added', 0)}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
