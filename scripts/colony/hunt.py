#!/usr/bin/env python3
"""The Hunter — public-web scan. Logs every run, including zero hits.

Writes counts to content/colony/public.json (safe to commit).
Writes lead names only to gitignored / WAR_ROOM private files, or a webhook.
Reddit and reviews stay research. Recruiter never messages those rows.
"""
from __future__ import annotations

import base64
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import budget
from common import (
    PUBLIC_PATH,
    SEEN_PATH,
    UA,
    entity_in,
    fetch,
    iso,
    key_for,
    leads_found_week,
    load_json,
    load_private_leads,
    load_public,
    looks_dfw,
    merge_leads,
    post_webhook,
    refresh_colony_size,
    refresh_guard,
    save_json,
    save_private_leads,
    write_admin_desk,
)

REDDIT_SUBS = ("realestate", "legaladvice", "personalfinance", "dallas", "texas")
REDDIT_Q_NATIONAL = (
    '(title OR assignment OR foreclosure OR "quiet title" OR "mortgage fraud") '
    "(Dallas OR DFW OR Texas OR Collin OR Denton OR Tarrant OR Rockwall OR CarolCorp "
    'OR "SN Servicing" OR "PMG Fund" OR HOInvest400 OR FBLIC)'
)
REDDIT_Q_LOCAL = "title OR mortgage OR foreclosure OR assignment OR lender OR 'quiet title' OR servicer"

HIT_WORDS = (
    "title defect",
    "title problem",
    "chain of title",
    "mortgage fraud",
    "foreclosure",
    "quiet title",
    "assignment",
    "deed of trust",
    "manufactured default",
    "servicer",
    "double assign",
    "wrong lender",
    "shady lender",
    "notary",
)

CFPB_TERMS = [
    "CarolCorp",
    "PMG Fund",
    "Private Mortgage Group",
    "SN Servicing",
    "HOInvest400",
    "Family Benefit Life",
    "August REI",
]
CFPB_COMPANIES = [
    "SN SERVICING CORPORATION",
    "UNITED WHOLESALE MORTGAGE",
    "ROCKET MORTGAGE, LLC",
]

COURT_QUERIES = [
    "CarolCorp",
    "PMG Fund I",
    '"quiet title" (Dallas OR Collin OR Denton OR Tarrant OR Rockwall)',
    "DTPA (mortgage OR assignment) (Dallas OR Collin OR Denton)",
]


def clip(text: str, n: int = 400) -> str:
    t = re.sub(r"\s+", " ", (text or "")).strip()
    return t[: n - 1] + "…" if len(t) > n else t


def is_hit(text: str) -> bool:
    t = (text or "").lower()
    if entity_in(t):
        return True
    return any(w in t for w in HIT_WORDS) and looks_dfw(t)


def lead_row(*, source: str, url: str, said: str, location: str = "", name: str = "", extra: str = "") -> dict:
    entity = entity_in(said + " " + extra) or entity_in(location)
    return {
        "id": key_for(source, url, name),
        "kind": "research",
        "outreach": False,
        "adult": False,
        "source": source,
        "name": name,
        "location": location,
        "address": "",
        "email": "",
        "phone": "",
        "url": url,
        "said": clip(said),
        "entity": entity,
        "pattern": "",
        "status": "queued",
        "found_at": iso(),
    }


def reddit_token() -> str:
    cid = (os.environ.get("REDDIT_CLIENT_ID") or "").strip()
    secret = (os.environ.get("REDDIT_CLIENT_SECRET") or "").strip()
    if not (cid and secret):
        return ""
    auth = base64.b64encode(f"{cid}:{secret}".encode()).decode()
    req = urllib.request.Request(
        "https://www.reddit.com/api/v1/access_token",
        data=b"grant_type=client_credentials",
        headers={
            "Authorization": f"Basic {auth}",
            "User-Agent": UA,
            "Content-Type": "application/x-www-form-urlencoded",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            data = json.loads(resp.read().decode())
        return data.get("access_token") or ""
    except (OSError, urllib.error.URLError, json.JSONDecodeError, UnicodeDecodeError):
        return ""


def reddit_scan() -> tuple[list[dict], str]:
    out: list[dict] = []
    notes = []
    token = reddit_token()
    if not token:
        notes.append("skipped public JSON (403) — set REDDIT_CLIENT_ID and REDDIT_CLIENT_SECRET")
        return out, "; ".join(notes)
    for sub in REDDIT_SUBS:
        q = REDDIT_Q_LOCAL if sub in {"dallas", "texas"} else REDDIT_Q_NATIONAL
        url = "https://oauth.reddit.com/r/{}/search?".format(sub) + urllib.parse.urlencode(
            {"q": q, "restrict_sr": "1", "sort": "new", "t": "month", "limit": "25"}
        )
        try:
            raw = fetch(url, timeout=20, headers={"User-Agent": UA, "Authorization": f"Bearer {token}"})
            data = json.loads(raw.decode())
        except (OSError, urllib.error.URLError, json.JSONDecodeError, UnicodeDecodeError) as exc:
            notes.append(f"r/{sub}: {exc}")
            time.sleep(0.4)
            continue
        children = ((data.get("data") or {}).get("children")) or []
        for child in children:
            post = child.get("data") or {}
            title = post.get("title") or ""
            body = post.get("selftext") or ""
            blob = title + "\n" + body
            if not is_hit(blob):
                continue
            permalink = post.get("permalink") or ""
            href = ("https://www.reddit.com" + permalink) if permalink.startswith("/") else (post.get("url") or "")
            loc = sub
            if looks_dfw(blob):
                loc = "DFW / Texas"
            out.append(lead_row(source="reddit", url=href, said=title + " — " + body, location=loc))
        time.sleep(0.5)
    return out, "; ".join(notes)


def cfpb_scan() -> tuple[list[dict], str]:
    out: list[dict] = []
    notes = []

    def pull(params: dict) -> None:
        url = "https://www.consumerfinance.gov/data-research/consumer-complaints/search/api/v1/?" + urllib.parse.urlencode(
            params
        )
        try:
            raw = fetch(url, timeout=25)
            data = json.loads(raw.decode())
        except (OSError, urllib.error.URLError, json.JSONDecodeError, UnicodeDecodeError) as exc:
            notes.append(str(exc))
            return
        hits = ((data.get("hits") or {}).get("hits")) or data.get("hits") or []
        if isinstance(hits, dict):
            hits = hits.get("hits") or []
        for row in hits[:15]:
            src = row.get("_source") or row
            cid = str(src.get("complaint_id") or src.get("complaintId") or "")
            company = src.get("company") or ""
            issue = src.get("issue") or ""
            happened = src.get("complaint_what_happened") or src.get("complaintWhatHappened") or ""
            state = src.get("state") or ""
            zc = str(src.get("zip_code") or src.get("zipCode") or "")
            city = src.get("city") or ""
            blob = " ".join([company, issue, happened, city, state])
            dfw_zip = zc.startswith("75") or zc[:3] in {"760", "761", "762", "750", "751", "752", "753", "754"}
            if state and state != "TX" and not entity_in(blob):
                continue
            if state == "TX" and not (dfw_zip or looks_dfw(blob) or entity_in(blob)):
                continue
            if not (entity_in(blob) or "mortgage" in blob.lower() or "title" in blob.lower() or "foreclos" in blob.lower()):
                continue
            href = f"https://www.consumerfinance.gov/data-research/consumer-complaints/search/detail/{cid}" if cid else url
            loc = ", ".join(x for x in [city, state, zc] if x)
            out.append(
                lead_row(
                    source="cfpb",
                    url=href,
                    said=f"{company} — {issue} — {happened}",
                    location=loc or "TX",
                    extra=company,
                )
            )

    for term in CFPB_TERMS:
        pull({"search_term": term, "size": 15, "sort": "created_date_desc"})
        time.sleep(0.3)
    for company in CFPB_COMPANIES:
        pull({"company": company, "state": "TX", "size": 10, "sort": "created_date_desc"})
        time.sleep(0.3)
    pull(
        {
            "search_term": "title defect OR assignment OR foreclosure",
            "product": "Mortgage",
            "state": "TX",
            "size": 15,
            "sort": "created_date_desc",
        }
    )
    # Dedup by id
    seen = set()
    uniq = []
    for row in out:
        if row["id"] in seen:
            continue
        seen.add(row["id"])
        uniq.append(row)
    return uniq, "; ".join(notes)


def courtlistener_scan() -> tuple[list[dict], str]:
    out: list[dict] = []
    notes = []
    token = (os.environ.get("COURTLISTENER_TOKEN") or os.environ.get("COURTLISTENER_API_KEY") or "").strip()
    headers = {"Authorization": f"Token {token}"} if token else None
    if not token:
        notes.append("skipped — CourtListener v4 needs COURTLISTENER_TOKEN")
        return out, "; ".join(notes)
    for query in COURT_QUERIES:
        for kind in ("o", "r"):
            url = "https://www.courtlistener.com/api/rest/v4/search/?" + urllib.parse.urlencode(
                {"q": query, "type": kind, "order_by": "dateFiled desc"}
            )
            try:
                raw = fetch(url, timeout=25, headers=headers)
                data = json.loads(raw.decode())
            except (OSError, urllib.error.URLError, json.JSONDecodeError, UnicodeDecodeError) as exc:
                notes.append(f"{kind}:{exc}")
                continue
            for row in (data.get("results") or [])[:6]:
                title = row.get("caseName") or row.get("snippet") or query
                abs_url = row.get("absolute_url") or ""
                if abs_url.startswith("/"):
                    abs_url = "https://www.courtlistener.com" + abs_url
                court = row.get("court") or row.get("court_id") or ""
                blob = f"{title} {court} {query}"
                if not (entity_in(blob) or looks_dfw(blob) or "quiet title" in (title or "").lower()):
                    continue
                out.append(
                    lead_row(
                        source="courtlistener",
                        url=abs_url,
                        said=title,
                        location=str(court),
                        name="",
                    )
                )
            time.sleep(0.3)
    seen = set()
    uniq = []
    for row in out:
        if row["id"] in seen:
            continue
        seen.add(row["id"])
        uniq.append(row)
    return uniq, "; ".join(notes)


def google_reviews_scan() -> tuple[list[dict], str]:
    key = (os.environ.get("GOOGLE_PLACES_API_KEY") or "").strip()
    if not key:
        return [], "skipped — set GOOGLE_PLACES_API_KEY"
    gate = budget.authorize(
        "hunter",
        "people_search_lookups",
        0.50,
        "Google Places text search + details for review scan",
    )
    if not gate.get("ok"):
        return [], f"skipped — budget: {gate.get('reason')}"
    out: list[dict] = []
    notes = []
    for q in ("SN Servicing Dallas", "CarolCorp Frisco", "Private Mortgage Group Dallas"):
        url = "https://maps.googleapis.com/maps/api/place/textsearch/json?" + urllib.parse.urlencode(
            {"query": q, "key": key}
        )
        try:
            data = json.loads(fetch(url, timeout=20).decode())
        except (OSError, urllib.error.URLError, json.JSONDecodeError, UnicodeDecodeError) as exc:
            notes.append(str(exc))
            continue
        for place in (data.get("results") or [])[:3]:
            pid = place.get("place_id") or ""
            if not pid:
                continue
            det = "https://maps.googleapis.com/maps/api/place/details/json?" + urllib.parse.urlencode(
                {"place_id": pid, "fields": "name,url,reviews", "key": key}
            )
            try:
                detail = json.loads(fetch(det, timeout=20).decode())
            except (OSError, urllib.error.URLError, json.JSONDecodeError, UnicodeDecodeError):
                continue
            result = detail.get("result") or {}
            for rev in (result.get("reviews") or [])[:5]:
                text = rev.get("text") or ""
                if not is_hit(text):
                    continue
                out.append(
                    lead_row(
                        source="google_reviews",
                        url=result.get("url") or "",
                        said=text,
                        location=q,
                        extra=result.get("name") or "",
                    )
                )
        time.sleep(0.3)
    return out, "; ".join(notes) or "ok"


def skipped(source: str, reason: str) -> tuple[list, str]:
    return [], reason


def main() -> int:
    seen_book = load_json(SEEN_PATH, {"ids": []})
    known = set(seen_book.get("ids") or [])
    public = load_public()
    scans = public.get("scans") or []

    sources = {
        "reddit": reddit_scan,
        "cfpb": cfpb_scan,
        "courtlistener": courtlistener_scan,
        "google_reviews": google_reviews_scan,
        "facebook": lambda: skipped("facebook", "skipped — Graph search is closed; needs a page token"),
        "nextdoor": lambda: skipped("nextdoor", "skipped — no public API"),
        "bbb": lambda: skipped("bbb", "skipped — no public API; search bbb.org by hand"),
        "county_clerks": lambda: skipped(
            "county_clerks",
            "skipped — Dallas/Collin/Denton/Tarrant/Rockwall clerk portals are login walls",
        ),
    }

    fresh: list[dict] = []
    source_counts = {}
    notes = {}
    for name, fn in sources.items():
        try:
            rows, note = fn()
        except Exception as exc:  # noqa: BLE001 — a dead source must not kill the scan log
            rows, note = [], f"error: {exc}"
        new_rows = []
        for row in rows:
            if row["id"] in known:
                continue
            known.add(row["id"])
            new_rows.append(row)
        source_counts[name] = len(new_rows)
        if note:
            notes[name] = note
        fresh.extend(new_rows)

    existing = load_private_leads()
    merged = merge_leads(existing, fresh)
    save_private_leads(merged)
    hook = post_webhook(fresh)

    research = sum(1 for r in fresh if r.get("kind") == "research")
    contactable = sum(1 for r in fresh if r.get("outreach"))
    scan = {
        "at": iso(),
        "hits": len(fresh),
        "research": research,
        "contactable": contactable,
        "sources": source_counts,
        "notes": notes,
    }
    if hook:
        scan["webhook"] = hook
    if os.environ.get("GITHUB_ACTIONS") == "true" and fresh and not hook:
        scan["notes"]["private"] = "lead bodies not persisted on Actions; set COLONY_LEADS_WEBHOOK or run on the Mac"

    scans.insert(0, scan)
    public["scans"] = scans[:56]
    hunter = public.get("hunter") or {}
    hunter["last_scan"] = scan["at"]
    hunter["scans_logged"] = len(public["scans"])
    hunter["leads_found_week"] = leads_found_week(public["scans"])
    hunter["research_leads"] = sum(1 for r in merged if r.get("kind") == "research")
    hunter["contactable_leads"] = sum(1 for r in merged if r.get("outreach"))
    hunter["sources"] = source_counts
    public["hunter"] = hunter
    public["updated"] = iso()
    refresh_colony_size(public)
    refresh_guard(public)
    save_json(PUBLIC_PATH, public)
    save_json(SEEN_PATH, {"ids": sorted(known)[-4000:], "updated": iso()})
    desk = write_admin_desk(public, merged)
    print(
        f"hunt hits={scan['hits']} research={research} contactable={contactable} "
        f"private={len(merged)} desk={desk or '-'}"
    )
    if notes:
        print("notes:", json.dumps(notes)[:500])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
