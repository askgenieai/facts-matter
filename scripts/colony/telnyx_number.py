#!/usr/bin/env python3
"""Buy one Dallas-area Telnyx DID (214 then 972). Writes TELNYX_FROM privately.

Does not set FACTS_MATTER_COLONY_SEND. Prints last four digits only.
"""
from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import budget
from common import UA, load_colony_env, set_colony_env

SEARCH = "https://api.telnyx.com/v2/available_phone_numbers"
ORDERS = "https://api.telnyx.com/v2/number_orders"
NPA = ("214", "972")


def _headers(key: str) -> dict:
    return {
        "Authorization": f"Bearer {key}",
        "Accept": "application/json",
        "Content-Type": "application/json",
        "User-Agent": UA,
    }


def _get(url: str, key: str):
    req = urllib.request.Request(url, headers=_headers(key))
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8", "replace"))


def _post(url: str, key: str, payload: dict):
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode(),
        headers=_headers(key),
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=45) as resp:
        return json.loads(resp.read().decode("utf-8", "replace"))


def last4(e164: str) -> str:
    digits = "".join(ch for ch in e164 if ch.isdigit())
    return digits[-4:] if len(digits) >= 4 else "????"


def monthly_cost(row: dict) -> float:
    info = row.get("cost_information") or {}
    try:
        return float(info.get("monthly_cost") or info.get("upfront_cost") or 2)
    except (TypeError, ValueError):
        return 2.0


def search_npa(key: str, npa: str) -> list[dict]:
    url = (
        f"{SEARCH}?filter[country_code]=US"
        f"&filter[national_destination_code]={npa}"
        f"&filter[phone_number_type]=local"
        f"&filter[features][]=voice"
        f"&filter[features][]=sms"
        f"&filter[limit]=5"
    )
    data = _get(url, key)
    return list(data.get("data") or [])


def pick_number(key: str) -> dict:
    for npa in NPA:
        rows = search_npa(key, npa)
        usable = []
        for row in rows:
            feats = {str(f).lower() for f in (row.get("features") or [])}
            # features may be list of strings or list of {name: ...}
            names = set()
            for f in row.get("features") or []:
                if isinstance(f, dict):
                    names.add(str(f.get("name") or "").lower())
                else:
                    names.add(str(f).lower())
            if "voice" in names or not names:
                usable.append(row)
        if usable:
            usable.sort(key=monthly_cost)
            return usable[0]
    raise RuntimeError("no 214/972 local DID with voice on Telnyx right now")


def main() -> int:
    load_colony_env()
    key = (os.environ.get("TELNYX_API_KEY") or "").strip()
    existing = (os.environ.get("TELNYX_FROM") or "").strip()
    if existing:
        print(f"telnyx_number: already have TELNYX_FROM ending {last4(existing)}")
        return 0
    if not key:
        print("telnyx_number: TELNYX_API_KEY empty — sign up first", file=sys.stderr)
        return 2
    try:
        row = pick_number(key)
    except (urllib.error.HTTPError, urllib.error.URLError, RuntimeError) as exc:
        print(f"telnyx_number: search failed: {exc}", file=sys.stderr)
        return 1
    e164 = str(row.get("phone_number") or "")
    if not e164:
        print("telnyx_number: empty phone_number", file=sys.stderr)
        return 1
    cost = monthly_cost(row)
    gate = budget.authorize(
        "recruiter",
        "sms_api_credits",
        max(cost, 2.0),
        f"Telnyx Dallas DID monthly ~${cost:.2f}",
    )
    if not gate.get("ok"):
        print(f"telnyx_number: budget blocked ({gate.get('reason')})", file=sys.stderr)
        return 3
    try:
        order = _post(ORDERS, key, {"phone_numbers": [{"phone_number": e164}]})
    except urllib.error.HTTPError as exc:
        print(f"telnyx_number: order http {exc.code}", file=sys.stderr)
        return 1
    set_colony_env("TELNYX_FROM", e164)
    status = ((order.get("data") or {}).get("status") if isinstance(order, dict) else "") or "submitted"
    print(f"telnyx_number: ordered …{last4(e164)} status={status} monthly~${cost:.2f}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
