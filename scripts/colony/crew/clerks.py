"""County clerk watch — Dallas, Collin, Denton, Tarrant, Rockwall.

Native email-alert APIs are not public. Guard Dog polls indexes every 30m
and texts Brad when a new instrument number appears. Operator still needs
to subscribe inside any clerk portal that requires a login; this module
does not create clerk accounts.
"""
from __future__ import annotations

import hashlib
import json
import re
import sys
import urllib.error
import urllib.parse
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parents[1]
ROOT = SCRIPTS.parents[1]
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

from common import UA, fetch, iso, load_colony_env, load_json  # noqa: E402
from crew.bus import (  # noqa: E402
    COLONY,
    clip,
    hash_id,
    load_book,
    load_dashboard,
    operator_alert,
    push_event,
    save_dashboard,
    save_private,
    save_public,
)

load_colony_env()

WATCH_PATH = COLONY / "clerk-watch.json"
INSTRUMENT_RE = re.compile(r"\b(20\d{2}[-/]?\d{4,12})\b")

PORTALS = (
    ("Dallas", "https://dallas.tx.publicsearch.us/"),
    ("Collin", "https://collin.tx.publicsearch.us/"),
    ("Denton", "https://denton.tx.publicsearch.us/"),
    ("Tarrant", "https://tarrant.tx.publicsearch.us/"),
    ("Rockwall", "https://www.rockwallcountytexas.com/113/Property-Records"),
)

NAMES = (
    "CarolCorp Inc",
    "CarolCorp",
    "Carol L. Ussery",
    "Private Mortgage Group",
    "PMG Fund No. 1",
    "PMG Fund I",
    "PMG Fund Manager LLC",
    "Amy Sayre",
    "John Bristol",
    "ICM Capital Markets",
    "Family Benefit Life Insurance Company",
    "FBLIC",
    "SN Servicing Corporation",
)


def empty_watch() -> dict:
    return {
        "updated": iso(),
        "note": "Colony polls these clerk indexes. Native email-alert signup needs an operator login inside the portal. No clerk account was created.",
        "counties": [c for c, _ in PORTALS],
        "names": list(NAMES),
        "checks": 0,
        "new": 0,
        "walled": 0,
        "instruments": [],
        "events": [],
    }


def _fp(url: str) -> dict:
    try:
        raw = fetch(url, timeout=20).decode("utf-8", "replace")
        status = 200
        err = ""
    except urllib.error.HTTPError as exc:
        raw = ""
        status = exc.code
        err = f"HTTP {exc.code}"
        try:
            raw = exc.read().decode("utf-8", "replace")
        except Exception:  # noqa: BLE001
            raw = ""
    except OSError as exc:
        return {"ok": False, "status": 0, "error": type(exc).__name__, "hash": "", "length": 0, "instruments": []}
    low = raw.lower()
    walled = "captcha" in low or ("cloudflare" in low and "challenge" in low) or status in {401, 403, 429}
    digest = hashlib.sha256(raw.encode("utf-8", "replace")).hexdigest()[:24] if raw else ""
    nums = sorted(set(INSTRUMENT_RE.findall(raw)))[:40]
    return {
        "ok": status == 200 and bool(raw) and not walled,
        "status": status,
        "error": err,
        "hash": digest,
        "length": len(raw),
        "walled": walled,
        "instruments": nums,
        "title": clip(re.sub(r"\s+", " ", raw[:200]), 80),
    }


def packed_instruments() -> list[dict]:
    """Disk evidence as a baseline the poll can diff against."""
    out = []
    defects = load_json(COLONY / "defects_master.json", {}) or {}
    for row in defects.get("items") or []:
        num = str(row.get("instrument") or "").strip()
        if not num:
            continue
        out.append(
            {
                "id": hash_id("packed", num),
                "instrument": num,
                "county": row.get("county") or "",
                "entity": row.get("entity") or "CarolCorp",
                "source": "packed",
                "label": clip(str(row.get("label") or ""), 120),
            }
        )
    icm = ROOT / "files" / "carolcorp" / "icm"
    if icm.exists():
        for p in icm.glob("*.pdf"):
            m = INSTRUMENT_RE.search(p.name)
            if not m:
                continue
            county = "Dallas" if "Dallas" in p.name else "Denton" if "Denton" in p.name else "Collin" if "Collin" in p.name else ""
            out.append(
                {
                    "id": hash_id("file", p.name),
                    "instrument": m.group(1),
                    "county": county,
                    "entity": "CarolCorp",
                    "source": "files",
                    "label": p.stem,
                }
            )
    return out


def search_url(portal: str, name: str) -> str:
    q = urllib.parse.quote(name)
    if "publicsearch.us" in portal:
        return portal.rstrip("/") + f"/results?department=RP&searchType=nameSearch&searchValue={q}"
    return portal


def run(*, alert: bool = True, use_llm: bool = False) -> dict:
    watch = load_book(WATCH_PATH, empty_watch())
    seen = {str(r.get("instrument") or ""): r for r in watch.get("instruments") or []}
    for row in packed_instruments():
        prev = seen.get(row["instrument"])
        if prev is None:
            seen[row["instrument"]] = row
        elif prev.get("source") in {"packed", "files"}:
            prev["label"] = row.get("label") or prev.get("label") or ""
            prev["county"] = prev.get("county") or row.get("county") or ""
    events = list(watch.get("events") or [])
    new_rows = []
    walled = 0
    hashes = dict(watch.get("hashes") or {})

    for county, url in PORTALS:
        fp = _fp(url)
        prev = hashes.get(county) or {}
        changed = bool(fp.get("hash") and prev.get("hash") and fp["hash"] != prev["hash"])
        if fp.get("walled") or not fp.get("ok"):
            walled += 1
        event = {
            "id": hash_id(county, fp.get("hash") or "", iso()),
            "at": iso(),
            "county": county,
            "url": url,
            "status": fp.get("status"),
            "walled": bool(fp.get("walled")),
            "kind": "change" if changed else ("baseline" if not prev.get("hash") else "ok"),
            "error": fp.get("error") or "",
        }
        hashes[county] = {"hash": fp.get("hash") or "", "status": fp.get("status"), "at": iso()}
        # Name probes — expected to wall on Tyler; still record.
        for name in NAMES[:4]:
            su = search_url(url, name)
            if su == url:
                continue
            sfp = _fp(su)
            if sfp.get("walled") or not sfp.get("ok"):
                walled += 1
                continue
            for num in sfp.get("instruments") or []:
                if num in seen:
                    continue
                row = {
                    "id": hash_id(county, num),
                    "instrument": num,
                    "county": county,
                    "entity": name,
                    "source": "clerk-poll",
                    "found_at": iso(),
                    "url": su,
                }
                seen[num] = row
                new_rows.append(row)
        events.append(event)

    alerts = 0
    for row in new_rows:
        msg = (
            f"Guard Dog: new {row.get('county')} instrument {row.get('instrument')} "
            f"{row.get('entity')}. factsmatterproject.org/carolcorp"
        )
        if alert:
            row["operator"] = operator_alert(msg, agent="guard", item="clerk new instrument")
            alerts += 1
        events.append({"id": row["id"], "at": iso(), "kind": "new-instrument", "instrument": row["instrument"], "county": row["county"]})

    watch["hashes"] = hashes
    watch["instruments"] = list(seen.values())[-500:]
    watch["events"] = events[-200:]
    watch["checks"] = int(watch.get("checks") or 0) + 1
    watch["new"] = int(watch.get("new") or 0) + len(new_rows)
    watch["walled"] = walled
    watch["alerted"] = int(watch.get("alerted") or 0) + alerts
    save_public(WATCH_PATH, watch)
    save_private("clerk-watch.json", {"new": len(new_rows), "walled": walled, "checks": watch["checks"]})

    dash = load_dashboard()
    dash.setdefault("upgrades", {})
    dash["upgrades"]["clerks"] = {
        "status": "LIVE",
        "counties": 5,
        "new": len(new_rows),
        "walled": walled,
        "note": "poll+SMS; portal email signup needs operator login",
    }
    line = f"Clerk watch 5 counties · {len(new_rows)} new · {walled} walled"
    push_event(dash, "guard", line, "alert" if new_rows else "scan")
    if new_rows:
        push_event(dash, "analyst", "New clerk instrument — review defects", "scan")
        push_event(dash, "hunter", "New clerk instrument — recrawl", "scan")
    save_dashboard(dash)
    return {
        "ok": True,
        "new": len(new_rows),
        "walled": walled,
        "instruments": len(seen),
        "alerts": alerts,
        "counties": 5,
    }
