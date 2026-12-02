"""SEC EDGAR watch — free data.sec.gov.

Watches UWM Holdings, United Wholesale Mortgage / United Shore, David C.
Schneider, and the existing PMG Fund I CIK. Free API only. Paid actors
stay off unless budget.authorize() passes and Brad asks.
"""
from __future__ import annotations

import json
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parents[1]
ROOT = SCRIPTS.parents[1]
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

from common import iso, load_colony_env, load_json  # noqa: E402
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

WATCH_PATH = COLONY / "edgar-watch.json"
EDGAR_UA = "FactsMatterColony/1.0 (factsmatter.tips@gmail.com; +https://factsmatterproject.org/)"

CIKS = (
    ("0001818874", "UWM Holdings Corporation"),
    ("0001974172", "PMG Fund I, LLC"),
)
SEARCHES = (
    '"United Wholesale Mortgage"',
    '"United Shore Financial Services"',
    '"David C. Schneider" UWM',
)
UWM_NEEDLES = ("uwm", "united wholesale", "united shore", "schneider")


def empty_watch() -> dict:
    return {"updated": iso(), "checks": 0, "new": 0, "filings": [], "events": []}


def _get(url: str, timeout: int = 25) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": EDGAR_UA, "Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read()
            return {"ok": True, "status": resp.status, "data": json.loads(raw.decode())}
    except urllib.error.HTTPError as exc:
        return {"ok": False, "status": exc.code, "error": f"HTTP {exc.code}"}
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "status": 0, "error": type(exc).__name__}


def cik_recent(cik: str, name: str, n: int = 8) -> list[dict]:
    url = f"https://data.sec.gov/submissions/CIK{cik}.json"
    hit = _get(url)
    if not hit.get("ok"):
        return [{"id": hash_id("edgar-err", cik), "cik": cik, "name": name, "error": hit.get("error"), "kind": "error"}]
    recent = ((hit["data"].get("filings") or {}).get("recent") or {})
    forms = recent.get("form") or []
    acc = recent.get("accessionNumber") or []
    filed = recent.get("filingDate") or []
    desc = recent.get("primaryDocDescription") or []
    out = []
    for i in range(min(n, len(forms))):
        accession = acc[i] if i < len(acc) else ""
        href = f"https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK={cik}"
        out.append(
            {
                "id": hash_id("edgar", cik, accession, forms[i]),
                "cik": cik,
                "name": name,
                "form": forms[i],
                "accession": accession,
                "filed": filed[i] if i < len(filed) else "",
                "description": clip(str(desc[i] if i < len(desc) else ""), 120),
                "url": href,
                "kind": "filing",
            }
        )
    return out


def fulltext(query: str) -> list[dict]:
    q = urllib.parse.quote(query)
    url = f"https://efts.sec.gov/LATEST/search-index?q={q}&dateRange=custom&startdt=2026-01-01&enddt=2026-12-31"
    hit = _get(url)
    if not hit.get("ok"):
        return []
    hits = ((hit.get("data") or {}).get("hits") or {}).get("hits") or []
    out = []
    for row in hits[:6]:
        src = row.get("_source") or {}
        file_id = (src.get("file_num") or src.get("adsh") or row.get("_id") or "")
        display = src.get("display_names") or src.get("entity") or query
        if isinstance(display, list):
            display = display[0] if display else query
        if isinstance(display, dict):
            display = display.get("entity_name") or display.get("name") or query
        name = clip(str(display), 80)
        blob = f"{name} {query}".lower()
        if not any(n in blob for n in UWM_NEEDLES):
            continue
        form = ""
        forms = src.get("form_type") or src.get("form") or ""
        if isinstance(forms, list):
            form = forms[0] if forms else ""
        else:
            form = str(forms)
        out.append(
            {
                "id": hash_id("efts", query, str(file_id)),
                "name": name,
                "form": form,
                "query": query,
                "filed": src.get("file_date") or src.get("period_ending") or "",
                "url": "https://www.sec.gov/edgar/search/",
                "kind": "search",
            }
        )
    return out


def run(*, alert: bool = True, use_llm: bool = False) -> dict:
    watch = load_book(WATCH_PATH, empty_watch())
    seen = {str(r.get("id") or ""): r for r in watch.get("filings") or []}
    fresh = []
    errors = 0
    for cik, name in CIKS:
        rows = cik_recent(cik, name)
        for row in rows:
            if row.get("kind") == "error":
                errors += 1
                continue
            if row["id"] in seen:
                continue
            seen[row["id"]] = row
            fresh.append(row)
    for q in SEARCHES:
        for row in fulltext(q):
            if row["id"] in seen:
                continue
            seen[row["id"]] = row
            fresh.append(row)

    # Drop full-text hits that are not UWM / United Shore / Schneider.
    kept = []
    for row in seen.values():
        blob = " ".join(str(row.get(k) or "") for k in ("name", "cik", "query")).lower()
        if row.get("kind") == "search" and not any(n in blob for n in UWM_NEEDLES):
            continue
        if row.get("kind") == "search" and "[phone]" in str(row.get("name") or ""):
            continue
        kept.append(row)
    seen = {str(r.get("id") or ""): r for r in kept}
    fresh = [r for r in fresh if r["id"] in seen]

    alerts = 0
    uwm_fresh = [
        r
        for r in fresh
        if "UWM" in (r.get("name") or "")
        or "Schneider" in (r.get("name") or "")
        or r.get("cik") == "0001818874"
    ]
    for row in uwm_fresh[:3]:
        msg = (
            f"EDGAR: {row.get('form') or 'filing'} {row.get('name')} "
            f"{row.get('filed') or ''} {row.get('accession') or ''}".strip()
        )
        if alert:
            row["operator"] = operator_alert(msg[:220], agent="analyst", item="edgar new filing")
            alerts += 1

    events = list(watch.get("events") or [])
    events.append({"at": iso(), "new": len(fresh), "errors": errors, "alerts": alerts})
    watch["filings"] = list(seen.values())[-200:]
    watch["events"] = events[-80:]
    watch["checks"] = int(watch.get("checks") or 0) + 1
    watch["new"] = int(watch.get("new") or 0) + len(fresh)
    save_public(WATCH_PATH, watch)
    save_private("edgar-watch.json", {"new": len(fresh), "alerts": alerts})

    dash = load_dashboard()
    dash.setdefault("upgrades", {})
    dash["upgrades"]["edgar"] = {"status": "LIVE", "new": len(fresh), "filings": len(seen), "source": "data.sec.gov"}
    push_event(dash, "analyst", f"EDGAR watch {len(fresh)} new / {len(seen)} packed", "alert" if fresh else "scan")
    save_dashboard(dash)
    return {"ok": True, "new": len(fresh), "filings": len(seen), "alerts": alerts, "errors": errors, "uwm_new": len(uwm_fresh)}
