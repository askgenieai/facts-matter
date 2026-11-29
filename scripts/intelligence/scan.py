#!/usr/bin/env python3
"""Intelligence scan — public web only. No paid APIs required.

Writes content/intelligence/feed.json. New hits go on the Intelligence
page. PDFs are staged in inbox.json for a human to drop onto the wall.
"""
from __future__ import annotations

import hashlib
import json
import re
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
FEED = ROOT / "content" / "intelligence" / "feed.json"
UA = "FactsMatterIntelligence/1.0 (+https://askgenieai.github.io/facts-matter/)"

QUERIES = [
    "CarolCorp Inc",
    "PMG LLC",
    "PMG Fund 1",
    "Carol Ussery",
    "August REI LLC",
    "SN Servicing",
    "FBLIC",
    "HOInvest400",
    "Family Benefit Life Insurance Company",
    "Private Mortgage Group LLC Texas",
]


def iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def fetch(url: str, timeout: int = 25) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


NEEDLES = (
    "carolcorp",
    "carol ussery",
    "pmg fund",
    "hoinvest400",
    "fblic",
    "sn servicing",
    "august rei",
    "privatemortgagegroup",
    "private mortgage group",
    "family benefit life",
)


def title_hits(title: str, query: str) -> bool:
    t = (title or "").lower()
    q = (query or "").lower()
    if "obituar" in t or "obit " in t or "funeral" in t or "memorial" in t:
        return False
    if re.search(r"\b\w+\s+carol ussery\b", t):
        return False
    for needle in NEEDLES:
        if needle in q and needle in t:
            return True
    words = [w for w in q.replace('"', "").split() if w not in {"llc", "inc", "texas", "company"} and len(w) > 3]
    return bool(words) and all(w in t for w in words[:2])


def news_rss(query: str) -> list[dict]:
    q = urllib.parse.quote(f'"{query}"')
    url = f"https://news.google.com/rss/search?q={q}&hl=en-US&gl=US&ceid=US:en"
    try:
        raw = fetch(url)
    except OSError:
        return []
    items = []
    try:
        root = ET.fromstring(raw)
    except ET.ParseError:
        return []
    for item in root.findall(".//item")[:8]:
        title = (item.findtext("title") or "").strip()
        link = (item.findtext("link") or "").strip()
        published = (item.findtext("pubDate") or "").strip()
        if title and link and title_hits(title, query):
            items.append({"title": title, "url": link, "source": "Google News", "query": query, "published": published})
    return items


def wayback(host: str) -> list[dict]:
    url = "https://web.archive.org/cdx/search/cdx?" + urllib.parse.urlencode(
        {"url": host, "output": "json", "limit": 5, "filter": "statuscode:200", "fl": "timestamp,original,statuscode", "from": "2024"}
    )
    try:
        raw = fetch(url)
        rows = json.loads(raw.decode())
    except (OSError, json.JSONDecodeError, UnicodeDecodeError):
        return []
    out = []
    for row in rows[1:4]:
        ts, original = row[0], row[1]
        snap = f"https://web.archive.org/web/{ts}/{original}"
        out.append(
            {
                "title": f"Wayback snapshot of {host} at {ts}",
                "url": snap,
                "source": "Wayback CDX",
                "query": host,
                "published": ts,
            }
        )
    return out


def courtlistener(query: str) -> list[dict]:
    url = "https://www.courtlistener.com/api/rest/v3/search/?" + urllib.parse.urlencode({"q": query, "type": "o", "order_by": "dateFiled desc"})
    try:
        raw = fetch(url)
        data = json.loads(raw.decode())
    except (OSError, json.JSONDecodeError, UnicodeDecodeError):
        return []
    out = []
    for row in (data.get("results") or [])[:5]:
        title = row.get("caseName") or row.get("snippet") or query
        abs_url = row.get("absolute_url") or ""
        if abs_url and abs_url.startswith("/"):
            abs_url = "https://www.courtlistener.com" + abs_url
        if title:
            out.append(
                {
                    "title": title,
                    "url": abs_url,
                    "source": "CourtListener",
                    "query": query,
                    "published": row.get("dateFiled") or "",
                }
            )
    return out


def key_for(item: dict) -> str:
    raw = (item.get("url") or "") + "|" + (item.get("title") or "")
    return hashlib.sha256(raw.encode()).hexdigest()[:16]


def looks_like_rebuttal(title: str) -> bool:
    t = title.lower()
    return bool(re.search(r"deny|denies|false|defam|rebut|response to|untrue", t))


def counter_note(title: str) -> str:
    return (
        "Counter-analysis queued. Compare the claim to the recorded self-dealing assignments "
        "(PMG LLC → PMG Fund 1, Carol Ussery both sides), the Vallejo triple-stack, "
        "Zamora/Angon/Fuentes double-sales, and PMG Fund I Form D ($0 sold / 0 investors). "
        f"Trigger headline: {title}"
    )


def main() -> int:
    feed = {"updated": iso(), "last_scan": iso(), "queries": QUERIES, "new_findings": 0, "items": [], "inbox": []}
    if FEED.exists():
        feed.update(json.loads(FEED.read_text()))
    known = {item.get("id") for item in (feed.get("items") or [])}
    fresh = []
    for q in QUERIES:
        fresh.extend(news_rss(q))
    fresh.extend(wayback("www.privatemortgagegroup.com"))
    fresh.extend(courtlistener("CarolCorp"))
    fresh.extend(courtlistener("PMG Fund I"))
    added = 0
    items = feed.get("items") or []
    inbox = feed.get("inbox") or []
    for hit in fresh:
        hid = key_for(hit)
        if hid in known:
            continue
        record = {
            "id": hid,
            "at": iso(),
            "title": hit["title"],
            "url": hit.get("url") or "",
            "source": hit.get("source") or "",
            "query": hit.get("query") or "",
            "published": hit.get("published") or "",
            "kind": "alert",
        }
        if looks_like_rebuttal(hit["title"]):
            record["kind"] = "rebuttal"
            record["counter"] = counter_note(hit["title"])
        items.insert(0, record)
        inbox.append(
            {
                "id": hid,
                "title": hit["title"],
                "url": hit.get("url") or "",
                "note": "Staged. Drop the clerk PDF into files/ and run npm run rebuild to put it on the wall.",
            }
        )
        known.add(hid)
        added += 1
    feed["items"] = items[:200]
    feed["inbox"] = inbox[-100:]
    feed["new_findings"] = added
    feed["last_scan"] = iso()
    feed["updated"] = iso()
    FEED.parent.mkdir(parents=True, exist_ok=True)
    FEED.write_text(json.dumps(feed, indent=2) + "\n")
    print(f"scan added={added} total={len(feed['items'])}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
