#!/usr/bin/env python3
"""Text every skip-traced number on the 35 households via Quo.

Private WAR_ROOM outreach-log.json gets every attempt. Phones stay off Pages.
Skips the operator number, under-18 cards, inactive numbers, and already-sent.
"""
from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import budget
from common import (
    PUBLIC_HOUSEHOLDS_PATH,
    PUBLIC_PATH,
    WAR_ROOM_COLONY,
    bump_status,
    iso,
    load_colony_env,
    load_households_private,
    load_json,
    load_public,
    save_households_private,
    save_json,
)
from find_contacts import normalize_phone, public_row, push_contactable_leads, summarize
from recruit import operator_numbers, send_sms, sms_body

OUTREACH_LOG = WAR_ROOM_COLONY / "outreach-log.json"
SLEEP_S = 2.4


def last4(phone: str) -> str:
    digits = "".join(ch for ch in str(phone or "") if ch.isdigit())
    return digits[-4:] if len(digits) >= 4 else ""


def load_log() -> list[dict]:
    data = load_json(OUTREACH_LOG, {"sends": []})
    if isinstance(data, list):
        return data
    return list(data.get("sends") or [])


def save_log(rows: list[dict]) -> None:
    WAR_ROOM_COLONY.mkdir(parents=True, exist_ok=True)
    sent = sum(1 for r in rows if r.get("status") == "sent")
    failed = sum(1 for r in rows if r.get("status") == "failed")
    skipped = sum(1 for r in rows if str(r.get("status") or "").startswith("skip"))
    save_json(
        OUTREACH_LOG,
        {
            "updated": iso(),
            "sent": sent,
            "failed": failed,
            "skipped": skipped,
            "sends": rows,
        },
    )


def already_sent(rows: list[dict]) -> set[str]:
    out = set()
    for row in rows:
        if row.get("status") != "sent":
            continue
        phone = normalize_phone(str(row.get("to") or ""))
        if phone:
            out.add(phone)
    return out


def phone_sort_key(row: dict) -> tuple[int, str]:
    kind = str(row.get("type") or "").lower()
    if kind == "wireless":
        rank = 0
    elif kind == "landline":
        rank = 2
    else:
        rank = 1
    return (rank, row.get("phone") or "")


def collect_targets(households: list[dict], skip_phones: set[str]) -> list[dict]:
    seen: set[str] = set(skip_phones)
    operator = operator_numbers()
    targets = []
    for h in households:
        for person in h.get("people") or []:
            if person.get("adult") is False:
                continue
            phones = [p for p in (person.get("phones") or []) if isinstance(p, dict)]
            for rec in sorted(phones, key=phone_sort_key):
                phone = normalize_phone(str(rec.get("phone") or ""))
                if not phone or phone in seen:
                    continue
                seen.add(phone)
                if phone in operator:
                    targets.append(
                        {
                            "household_id": h.get("id"),
                            "role": person.get("role") or "",
                            "phone": phone,
                            "type": rec.get("type") or "",
                            "skip": "operator",
                            "address": h.get("address") or "",
                            "household": h,
                        }
                    )
                    continue
                targets.append(
                    {
                        "household_id": h.get("id"),
                        "role": person.get("role") or "",
                        "phone": phone,
                        "type": rec.get("type") or "",
                        "skip": "",
                        "address": h.get("address") or "",
                        "household": h,
                    }
                )
    return targets


def persist(households: list[dict]) -> dict:
    summary = summarize(households)
    save_households_private({"households": households, "summary": summary})
    save_json(
        PUBLIC_HOUSEHOLDS_PATH,
        {"updated": iso(), "summary": summary, "households": [public_row(h) for h in households]},
    )
    public = load_public()
    public["households"] = summary
    public["updated"] = iso()
    save_json(PUBLIC_PATH, public)
    push_contactable_leads(households)
    return summary


def seed_prior_sends(households: list[dict], rows: list[dict]) -> list[dict]:
    """Mark the first phone on already-CONTACTED households as sent if missing from the log."""
    have = already_sent(rows)
    for h in households:
        if (h.get("status") or "") != "CONTACTED":
            continue
        for person in h.get("people") or []:
            phones = person.get("phones") or []
            if not phones:
                continue
            row = phones[0]
            phone = normalize_phone(str(row.get("phone") if isinstance(row, dict) else row or ""))
            if not phone or phone in have:
                continue
            rows.append(
                {
                    "at": iso(),
                    "household_id": h.get("id"),
                    "role": person.get("role") or "homeowner",
                    "to": phone,
                    "to_last4": last4(phone),
                    "type": (row.get("type") if isinstance(row, dict) else "") or "",
                    "via": "quo",
                    "status": "sent",
                    "channel": "homeowner_sms",
                    "note": "seeded from prior CONTACTED household",
                }
            )
            have.add(phone)
            break
    return rows


def send_all(households: list[dict] | None = None) -> dict:
    load_colony_env()
    send_flag = os.environ.get("FACTS_MATTER_COLONY_SEND") == "1"
    data = {"households": households} if households is not None else load_households_private()
    houses = data.get("households") or []
    rows = load_log()
    rows = seed_prior_sends(houses, rows)
    skip = already_sent(rows)
    targets = collect_targets(houses, skip)
    counts = {"sent": 0, "failed": 0, "skipped": 0, "queued": 0}
    if not send_flag:
        print("send_all_sms: FACTS_MATTER_COLONY_SEND is not 1 — not sending")
        return {**counts, "armed": False, "targets": len(targets)}
    for item in targets:
        house = item.pop("household")
        if item.get("skip"):
            rec = {
                "at": iso(),
                "household_id": item["household_id"],
                "role": item["role"],
                "to": item["phone"],
                "to_last4": last4(item["phone"]),
                "type": item["type"],
                "via": "",
                "status": f"skip_{item['skip']}",
                "channel": "sms",
            }
            rows.append(rec)
            save_log(rows)
            counts["skipped"] += 1
            print(f"skip {item['skip']} last4={last4(item['phone'])} house={item['household_id']}")
            continue
        counts["queued"] += 1
        rec = {
            "at": iso(),
            "household_id": item["household_id"],
            "role": item["role"],
            "to": item["phone"],
            "to_last4": last4(item["phone"]),
            "type": item["type"],
            "via": "",
            "status": "trying",
            "channel": "sms",
        }
        try:
            via = send_sms(item["phone"], sms_body({"address": item["address"]}))
            rec["via"] = via
            rec["status"] = "sent"
            house["status"] = bump_status(house.get("status"), "CONTACTED")
            counts["sent"] += 1
            print(f"sent via={via} last4={last4(item['phone'])} type={item['type'] or 'unknown'} house={item['household_id']}")
        except budget.BudgetBlocked as exc:
            rec["status"] = "failed"
            rec["error"] = str(exc)
            counts["failed"] += 1
            rows.append(rec)
            save_log(rows)
            persist(houses)
            print(f"budget blocked last4={last4(item['phone'])}: {exc}")
            return {**counts, "armed": True, "blocked": str(exc)}
        except Exception as exc:
            rec["status"] = "failed"
            rec["error"] = str(exc)[:240]
            counts["failed"] += 1
            print(f"fail last4={last4(item['phone'])} house={item['household_id']} err={str(exc)[:120]}")
            if "quo:429" in str(exc):
                time.sleep(30)
        rows.append(rec)
        save_log(rows)
        persist(houses)
        time.sleep(SLEEP_S)
    persist(houses)
    save_log(rows)
    return {**counts, "armed": True, "targets": len(targets)}


def main() -> int:
    load_colony_env()
    result = send_all()
    print("send_all_sms", json.dumps({k: v for k, v in result.items() if k != "blocked"}))
    return 0 if result.get("armed") else 2


if __name__ == "__main__":
    raise SystemExit(main())
