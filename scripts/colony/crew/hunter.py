"""Hunter — find targets and evidence. Writes new_targets.json."""
from __future__ import annotations

import json
import sys
import time
import urllib.error
import urllib.parse
import xml.etree.ElementTree as ET
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parents[1]
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

from common import UA, entity_in, fetch, iso, key_for, load_colony_env  # noqa: E402
from crew.bus import (  # noqa: E402
    NEW_TARGETS_PATH,
    clip,
    empty_targets,
    load_book,
    load_crew_state,
    load_dashboard,
    merge_items,
    public_target,
    push_event,
    save_dashboard,
    save_private,
    save_public,
)
from crew.llm import summarize  # noqa: E402

load_colony_env()

CLERK_PORTALS = (
    ("Dallas", "https://dallas.tx.publicsearch.us/"),
    ("Collin", "https://collin.tx.publicsearch.us/"),
    ("Denton", "https://denton.tx.publicsearch.us/"),
    ("Tarrant", "https://tarrant.tx.publicsearch.us/"),
    ("Rockwall", "https://www.rockwallcountytexas.com/113/Property-Records"),
)
CLERK_NAMES = ("CarolCorp", "PMG", "FBLIC", "ICM", "Family Benefit Life", "Private Mortgage Group")
NEWS_TERMS = (
    "CarolCorp Inc",
    "Private Mortgage Group Texas",
    "United Wholesale Mortgage Cenlar",
    "Black Mann Graham",
    "McCarthy Holthus",
    "Shellpoint Mortgage Servicing",
    "NewRez LLC",
)
COURT_TERMS = (
    "CarolCorp",
    "Private Mortgage Group",
    "United Wholesale Mortgage",
    "Black Mann Graham",
    "McCarthy Holthus",
    "DC-26-22025",
    "NewRez",
    "Shellpoint Mortgage Servicing",
    "Colbert v. NewRez",
    "Maletick v. NewRez",
    "Murray v. NewRez",
)
CFPB_FAST = (
    ("search_term", "CarolCorp"),
    ("company", "UNITED WHOLESALE MORTGAGE"),
    ("company", "CENLAR FSB"),
    ("company", "SHELLPOINT PARTNERS, LLC"),
    ("company", "NEWREZ LLC"),
)


def _row(source: str, url: str, said: str, **extra) -> dict:
    entity = extra.get("entity") or entity_in(said) or extra.get("query") or ""
    row = {
        "id": extra.get("id") or key_for(source, url, said[:80]),
        "source": source,
        "url": url,
        "said": clip(said),
        "entity": entity,
        "kind": extra.get("kind") or "research",
        "handoff": extra.get("handoff") or "analyst",
        "found_at": iso(),
        "location": extra.get("location") or "",
        "instrument": extra.get("instrument") or "",
        "document": bool(extra.get("document") or extra.get("instrument")),
    }
    return public_target(row)


def google_news(terms: tuple[str, ...]) -> tuple[list[dict], str]:
    out: list[dict] = []
    notes = []
    for term in terms:
        q = urllib.parse.quote(f'"{term}"')
        url = f"https://news.google.com/rss/search?q={q}&hl=en-US&gl=US&ceid=US:en"
        try:
            raw = fetch(url, timeout=20)
            root = ET.fromstring(raw)
        except (OSError, ET.ParseError, UnicodeDecodeError) as exc:
            notes.append(f"{term}: {type(exc).__name__}")
            continue
        for item in root.findall(".//item")[:8]:
            title = (item.findtext("title") or "").strip()
            link = (item.findtext("link") or "").strip()
            if not title:
                continue
            blob = (title + " " + term).lower()
            if not (entity_in(blob) or term.lower().split()[0] in blob):
                continue
            out.append(_row("google_news", link, title, query=term, handoff="analyst"))
        time.sleep(0.25)
    return out, "; ".join(notes) or "ok"


def cfpb_fast() -> tuple[list[dict], str]:
    out: list[dict] = []
    notes = []
    for key, value in CFPB_FAST:
        url = "https://www.consumerfinance.gov/data-research/consumer-complaints/search/api/v1/?" + urllib.parse.urlencode(
            {key: value, "size": 8, "sort": "created_date_desc"}
        )
        try:
            data = json.loads(fetch(url, timeout=25).decode())
        except (OSError, json.JSONDecodeError, UnicodeDecodeError) as exc:
            notes.append(str(exc))
            continue
        hits = ((data.get("hits") or {}).get("hits")) or []
        for row in hits[:8]:
            src = row.get("_source") or row
            cid = str(src.get("complaint_id") or "")
            company = src.get("company") or ""
            issue = src.get("issue") or ""
            href = f"https://www.consumerfinance.gov/data-research/consumer-complaints/search/detail/{cid}" if cid else url
            out.append(
                _row(
                    "cfpb",
                    href,
                    f"{company} — {issue}",
                    entity=company,
                    kind="complaint",
                    handoff="recruiter",
                    location=str(src.get("state") or ""),
                )
            )
        time.sleep(0.2)
    return out, "; ".join(notes) or "ok"


def courtlistener_scan() -> tuple[list[dict], str]:
    import os

    out: list[dict] = []
    notes = []
    token = (os.environ.get("COURTLISTENER_TOKEN") or os.environ.get("COURTLISTENER_API_KEY") or "").strip()
    if not token:
        notes.append("CourtListener v4 unkeyed — HTML search only")
        for term in COURT_TERMS[:4]:
            url = "https://www.courtlistener.com/?" + urllib.parse.urlencode({"q": term, "type": "o"})
            try:
                raw = fetch(url, timeout=20).decode("utf-8", "replace")
            except OSError as exc:
                notes.append(f"{term}: {type(exc).__name__}")
                continue
            low = raw.lower()
            if term.lower() in low and "courtlistener" in low:
                out.append(_row("courtlistener", url, f"CourtListener index hit: {term}", query=term, handoff="analyst", kind="docket"))
            time.sleep(0.2)
        return out, "; ".join(notes)
    headers = {"Authorization": f"Token {token}", "User-Agent": UA}
    for term in COURT_TERMS:
        url = "https://www.courtlistener.com/api/rest/v4/search/?" + urllib.parse.urlencode(
            {"q": term, "type": "o", "order_by": "dateFiled desc"}
        )
        try:
            data = json.loads(fetch(url, timeout=25, headers=headers).decode())
        except (OSError, json.JSONDecodeError, UnicodeDecodeError, urllib.error.URLError) as exc:
            notes.append(f"{term}: {exc}")
            continue
        for row in (data.get("results") or [])[:5]:
            title = row.get("caseName") or row.get("snippet") or term
            abs_url = row.get("absolute_url") or ""
            if abs_url.startswith("/"):
                abs_url = "https://www.courtlistener.com" + abs_url
            out.append(_row("courtlistener", abs_url, title, query=term, handoff="analyst", kind="docket"))
        time.sleep(0.2)
    return out, "; ".join(notes) or "ok"


def clerks_probe() -> tuple[list[dict], str]:
    out: list[dict] = []
    notes = []
    for county, url in CLERK_PORTALS:
        try:
            raw = fetch(url, timeout=20).decode("utf-8", "replace")
        except OSError as exc:
            notes.append(f"{county}: {type(exc).__name__}")
            continue
        low = raw.lower()
        if "login" in low and "search" in low:
            notes.append(f"{county}: index loaded (login/search wall)")
        hits = [n for n in CLERK_NAMES if n.lower() in low]
        if hits:
            out.append(
                _row(
                    "county_clerk",
                    url,
                    f"{county} clerk HTML mentions {', '.join(hits)}",
                    location=county,
                    handoff="analyst",
                    kind="instrument",
                    document=True,
                )
            )
        else:
            notes.append(f"{county}: homepage live, names not in landing HTML")
        time.sleep(0.2)
    return out, "; ".join(notes) or "ok"


def existing_hunt(fast: bool) -> tuple[list[dict], str]:
    """Reuse hunt.py scanners when Crawl4AI is available and this is not a fast test."""
    if fast:
        return [], "fast path — skipped hunt.py crawl"
    try:
        import hunt
    except Exception as exc:  # noqa: BLE001
        return [], f"hunt.py skipped ({type(exc).__name__})"
    argv = ["--source", "cfpb", "--source", "courtlistener", "--source", "news", "--source", "county_clerks"]
    try:
        hunt.main(argv)
    except Exception as exc:  # noqa: BLE001
        return [], f"hunt.py error: {exc}"
    return [], "hunt.py ran"


def run(*, fast: bool = True, use_llm: bool = True) -> dict:
    book = load_book(NEW_TARGETS_PATH, empty_targets())
    existing = list(book.get("items") or [])
    fresh: list[dict] = []
    notes: dict[str, str] = {}
    counts: dict[str, int] = {}

    jobs = [
        ("cfpb", cfpb_fast),
        ("google_news", lambda: google_news(NEWS_TERMS if not fast else NEWS_TERMS[:3])),
        ("courtlistener", courtlistener_scan),
        ("county_clerks", clerks_probe),
    ]
    for name, fn in jobs:
        try:
            rows, note = fn()
        except Exception as exc:  # noqa: BLE001
            rows, note = [], f"error: {exc}"
        notes[name] = note
        counts[name] = len(rows)
        fresh.extend(rows)

    hunt_note = existing_hunt(fast)[1]
    notes["hunt_py"] = hunt_note

    items, added = merge_items(existing, fresh)
    book["items"] = items
    book["count"] = len(items)
    book["new"] = added
    book["last_notes"] = notes
    book["last_counts"] = counts
    save_public(NEW_TARGETS_PATH, book)
    save_private("new_targets.json", book)

    dash = load_dashboard()
    dash["status"] = "LIVE"
    dash["hunter"] = {"last_run": iso(), "new_targets": added, "sources": counts, "total": len(items)}
    line = f"Hunter {added} new / {len(items)} total"
    if use_llm:
        summary = summarize("hunter", {"new": added, "counts": counts, "notes": notes})
        dash["llm"] = load_crew_state().get("gemini_model") or ""
        line = summary or line
    push_event(dash, "hunter", line, "scan" if added else "ok")
    if added:
        push_event(dash, "analyst", f"{added} hunter rows waiting for defect scan", "scan")
        push_event(dash, "recruiter", f"{added} hunter rows waiting — outreach HELD", "hold")
    save_dashboard(dash)
    return {"ok": True, "new": added, "total": len(items), "counts": counts, "notes": notes}
