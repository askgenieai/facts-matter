#!/usr/bin/env python3
"""Crawl4AI / TinyFish scanners for the Hunter rotation."""
from __future__ import annotations

import hashlib
import json
import re
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

from common import (
    HUNT_STATE_PATH,
    UA,
    entity_in,
    fetch,
    iso,
    key_for,
    load_json,
    looks_dfw,
    save_json,
)
from crawl_engine import (
    ENGINE_NAME,
    crtsh_names,
    crawl_many,
    dns_snapshot,
    ssl_snapshot,
    tinyfish_search,
    urllib_get,
)
import handoff

CLERK_PORTALS = (
    ("Dallas", "https://dallas.tx.publicsearch.us/"),
    ("Collin", "https://collin.tx.publicsearch.us/"),
    ("Denton", "https://denton.tx.publicsearch.us/"),
    ("Tarrant", "https://tarrant.tx.publicsearch.us/"),
    ("Rockwall", "https://www.rockwallcountytexas.com/113/Property-Records"),
)
CLERK_NAMES = ("CarolCorp", "PMG", "Jennington", "Gold Coast Equity", "BMG")

BBB_TERMS = (
    "United Wholesale Mortgage",
    "Cenlar",
    "Rocket Mortgage",
    "CarolCorp",
    "Private Mortgage Group",
    "Shellpoint",
    "NewRez",
)
REDDIT_CRAWL_SUBS = ("mortgage", "realestate", "legaladvice")
REDDIT_CRAWL_Q = "UWM OR \"United Wholesale Mortgage\" OR Cenlar OR Shellpoint OR NewRez OR \"foreclosure fraud\" Texas"
NEWS_TERMS = (
    "United Wholesale Mortgage",
    "Cenlar",
    "Rocket Mortgage",
    "CarolCorp",
    "Private Mortgage Group",
    "Carol Ussery",
    "PMG Fund 1",
    "Shellpoint Mortgage Servicing",
    "NewRez LLC",
    "Rithm Capital",
)
INDUSTRY_URLS = (
    "https://www.housingwire.com/?s=United+Wholesale+Mortgage",
    "https://www.housingwire.com/?s=Cenlar",
    "https://www.housingwire.com/?s=Shellpoint",
    "https://www.housingwire.com/?s=NewRez",
    "https://www.nationalmortgagenews.com/search?query=United%20Wholesale%20Mortgage",
    "https://www.nationalmortgagenews.com/search?query=Shellpoint",
    "https://dsnews.com/?s=United+Wholesale+Mortgage",
    "https://www.mpamag.com/us/search?q=Shellpoint",
)
COURT_CRAWL_TERMS = (
    "United Wholesale Mortgage",
    "Cenlar FSB",
    "Black Mann Graham",
    "NewRez",
    "Shellpoint Mortgage Servicing",
    "Colbert v. NewRez",
    "Maletick v. NewRez",
    "Murray v. NewRez",
)
SOS_NAMES = (
    "CarolCorp",
    "PMG Fund 1",
    "PMG Fund 2",
    "Jennington Group",
    "Gold Coast Equity LLC",
)
PMG_HOST = "privatemortgagegroup.com"
PMG_WWW = "www.privatemortgagegroup.com"
PMG_URL = "https://www.privatemortgagegroup.com/"
PMG_APEX_URL = "https://privatemortgagegroup.com/"
NOTICE_AT = "2026-11-28T19:20:00Z"  # 13:20 CST package delivery
BASELINE_WAYBACK = "20261127230230"
NMLS_URL = "https://www.nmlsconsumeraccess.org/EntityDetails.aspx/INDIVIDUAL/244917"
NMLS_URLS = (
    "https://www.nmlsconsumeraccess.org/EntityDetails.aspx/INDIVIDUAL/244917",
    "https://www.nmlsconsumeraccess.org/EntityDetails.aspx/COMPANY/3013",
)
EDGAR_URLS = (
    "https://efts.sec.gov/LATEST/search-index?q=%22GSMBS%202021-PJ8%22",
    "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=0001974172&type=&dateb=&owner=include&count=40",
    "https://efts.sec.gov/LATEST/search-index?q=Schneider%20GSMBS",
    "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=0001650733&type=&dateb=&owner=include&count=40",
    "https://efts.sec.gov/LATEST/search-index?q=NewRez",
)
EDGAR_JSON = "https://data.sec.gov/submissions/CIK0001974172.json"
EDGAR_UA = "FactsMatterColony/1.0 (factsmatter.tips@gmail.com; +https://factsmatterproject.org/)"

INSTRUMENT_RE = re.compile(r"\b(20\d{2}[-/]\d{4,9}|20\d{10,12})\b")
NEEDLES = (
    "carolcorp",
    "private mortgage group",
    "pmg fund",
    "jennington",
    "gold coast equity",
    "united wholesale",
    "cenlar",
    "rocket mortgage",
    "black mann graham",
    "black, mann",
    "carol ussery",
    "schneider",
    "gsmb 2021-pj8",
    "gsmbs 2021-pj8",
    "shellpoint",
    "newrez",
    "rithm capital",
)


def _hit_blob(text: str) -> bool:
    t = (text or "").lower()
    if entity_in(t):
        return True
    return any(n in t for n in NEEDLES)


def _clip(text: str, n: int = 400) -> str:
    t = re.sub(r"\s+", " ", (text or "")).strip()
    return t[: n - 1] + "…" if len(t) > n else t


def _lead(*, source: str, url: str, said: str, location: str = "", extra: str = "", instrument: str = "", handoff_to: str = "intel") -> dict:
    blob = said + " " + extra
    return {
        "id": key_for(source, url, instrument or said[:80]),
        "kind": "research",
        "outreach": False,
        "adult": False,
        "source": source,
        "name": "",
        "location": location,
        "address": "",
        "email": "",
        "phone": "",
        "url": url,
        "said": _clip(said),
        "entity": entity_in(blob) or "",
        "instrument": instrument,
        "pattern": "",
        "status": "queued",
        "found_at": iso(),
        "handoff": handoff_to,
        "engine": ENGINE_NAME,
    }


def load_state() -> dict:
    return load_json(
        HUNT_STATE_PATH,
        {"engine": ENGINE_NAME, "backup": "TinyFish", "last": {}, "hashes": {}, "updated": None},
    )


def save_state(state: dict) -> None:
    state["engine"] = ENGINE_NAME
    state["updated"] = iso()
    save_json(HUNT_STATE_PATH, state)


def county_clerks_scan() -> tuple[list[dict], str]:
    urls = [u for _, u in CLERK_PORTALS]
    pages = crawl_many(urls)
    notes = []
    out: list[dict] = []
    engines = set()
    for (county, url), page in zip(CLERK_PORTALS, pages):
        engines.add(page.get("engine") or ENGINE_NAME)
        md = page.get("markdown") or ""
        if not page.get("success"):
            notes.append(f"{county}: {page.get('error') or 'no page'}")
            continue
        low = md.lower()
        if "login" in low and "search" not in low:
            notes.append(f"{county}: login wall")
        found_names = [n for n in CLERK_NAMES if n.lower() in low]
        instruments = INSTRUMENT_RE.findall(md)[:8]
        if found_names or (_hit_blob(md) and instruments):
            said = f"{county} clerk index — " + ", ".join(found_names or ["entity mention"])
            if instruments:
                said += " instruments " + ", ".join(instruments[:5])
            row = _lead(
                source="county_clerks",
                url=url,
                said=said,
                location=county,
                extra=" ".join(found_names),
                instrument=instruments[0] if instruments else "",
                handoff_to="builder",
            )
            out.append(row)
            if instruments:
                handoff.to_builder(row, md[:8000])
            else:
                handoff.to_intel(
                    {
                        "id": row["id"],
                        "title": said,
                        "url": url,
                        "source": f"{county} County Clerk",
                        "query": ", ".join(CLERK_NAMES),
                        "kind": "alert",
                        "markdown": md[:4000],
                    }
                )
        elif "official record" in low or "search" in low or "county clerk" in low:
            notes.append(f"{county}: index loaded, no target names on landing page")
        else:
            notes.append(f"{county}: scanned")
    engine_note = "engine " + ",".join(sorted(engines))
    notes.append(engine_note)
    return out, "; ".join(notes)


def bbb_scan() -> tuple[list[dict], str]:
    urls = [
        "https://www.bbb.org/search?" + urllib.parse.urlencode({"find_country": "USA", "find_text": term})
        for term in BBB_TERMS
    ]
    pages = crawl_many(urls)
    out = []
    notes = []
    for term, page in zip(BBB_TERMS, pages):
        md = page.get("markdown") or ""
        if not page.get("success"):
            notes.append(f"{term}: {page.get('error') or 'fail'}")
            continue
        if "captcha" in md.lower() or "access denied" in md.lower():
            notes.append(f"{term}: bot wall")
            continue
        if not _hit_blob(md) and term.lower() not in md.lower():
            notes.append(f"{term}: 0")
            continue
        row = _lead(
            source="bbb",
            url=page.get("url") or "",
            said=f"BBB search {term} — {_clip(md, 280)}",
            extra=term,
            handoff_to="intel",
        )
        out.append(row)
        handoff.to_intel(
            {
                "id": row["id"],
                "title": f"BBB hit: {term}",
                "url": row["url"],
                "source": "BBB",
                "query": term,
                "outreach_worthy": True,
                "markdown": md[:4000],
            }
        )
    return out, "; ".join(notes) or "ok"


def reddit_crawl_scan() -> tuple[list[dict], str]:
    urls = [
        "https://old.reddit.com/r/{}/search?".format(sub)
        + urllib.parse.urlencode({"q": REDDIT_CRAWL_Q, "restrict_sr": "on", "sort": "new", "t": "month"})
        for sub in REDDIT_CRAWL_SUBS
    ]
    pages = crawl_many(urls)
    out = []
    notes = []
    for sub, page in zip(REDDIT_CRAWL_SUBS, pages):
        md = page.get("markdown") or ""
        if not page.get("success"):
            notes.append(f"r/{sub}: {page.get('error') or 'fail'}")
            continue
        if "blocked" in md.lower() and "reddit" in md.lower():
            notes.append(f"r/{sub}: blocked")
            continue
        if not _hit_blob(md):
            notes.append(f"r/{sub}: 0")
            continue
        row = _lead(
            source="reddit",
            url=page.get("url") or "",
            said=f"r/{sub} — {_clip(md, 280)}",
            location=sub,
            handoff_to="intel",
        )
        out.append(row)
        handoff.to_intel(
            {
                "id": row["id"],
                "title": f"Reddit r/{sub} match",
                "url": row["url"],
                "source": "Reddit",
                "query": REDDIT_CRAWL_Q,
                "outreach_worthy": handoff.outreach_worthy(md),
                "markdown": md[:4000],
            }
        )
    return out, "; ".join(notes) or "ok"


def _news_rss(query: str) -> list[dict]:
    q = urllib.parse.quote(f'"{query}"')
    url = f"https://news.google.com/rss/search?q={q}&hl=en-US&gl=US&ceid=US:en"
    try:
        raw = fetch(url, timeout=20)
        root = ET.fromstring(raw)
    except (OSError, ET.ParseError):
        return []
    items = []
    for item in root.findall(".//item")[:6]:
        title = (item.findtext("title") or "").strip()
        link = (item.findtext("link") or "").strip()
        published = (item.findtext("pubDate") or "").strip()
        if title and link and (_hit_blob(title) or query.lower() in title.lower()):
            low = title.lower()
            if "obituar" in low or "obit " in low or "funeral" in low or "memorial" in low:
                continue
            items.append({"title": title, "url": link, "published": published, "query": query})
    return items


def news_scan() -> tuple[list[dict], str]:
    out = []
    notes = []
    seen = set()
    for term in NEWS_TERMS:
        hits = _news_rss(term)
        if not hits:
            extra, tf_note = tinyfish_search(term + " Texas mortgage")
            if tf_note and tf_note != "ok" and "idle" not in tf_note:
                notes.append(tf_note)
            for item in extra[:5]:
                hits.append(
                    {
                        "title": item.get("title") or "",
                        "url": item.get("url") or "",
                        "published": "",
                        "query": term,
                    }
                )
        for hit in hits:
            hid = key_for("news", hit.get("url") or "", hit.get("title") or "")
            if hid in seen:
                continue
            seen.add(hid)
            worthy = handoff.outreach_worthy(hit.get("title") or "")
            row = _lead(
                source="news",
                url=hit.get("url") or "",
                said=hit.get("title") or "",
                extra=term,
                handoff_to="intel",
            )
            row["id"] = hid
            row["outreach_worthy"] = worthy
            out.append(row)
            handoff.to_intel(
                {
                    "id": hid,
                    "title": hit.get("title") or "",
                    "url": hit.get("url") or "",
                    "source": "Google News",
                    "query": term,
                    "published": hit.get("published") or "",
                    "outreach_worthy": worthy,
                    "kind": "alert",
                }
            )
    return out, "; ".join(notes) or "ok"


def industry_news_scan() -> tuple[list[dict], str]:
    pages = crawl_many(list(INDUSTRY_URLS))
    out = []
    notes = []
    for page in pages:
        md = page.get("markdown") or ""
        url = page.get("url") or ""
        if not page.get("success"):
            notes.append((url or "industry") + ": " + (page.get("error") or "fail"))
            continue
        if not _hit_blob(md):
            continue
        title = page.get("title") or _clip(md, 120)
        worthy = handoff.outreach_worthy(title, md)
        row = _lead(source="industry_news", url=url, said=title, handoff_to="intel")
        row["outreach_worthy"] = worthy
        out.append(row)
        handoff.to_intel(
            {
                "id": row["id"],
                "title": title,
                "url": url,
                "source": "industry press",
                "query": "UWM Cenlar CarolCorp",
                "outreach_worthy": worthy,
                "markdown": md[:4000],
            }
        )
    return out, "; ".join(notes) or "ok"


def _normalize_pmg_html(raw: str) -> str:
    """Cloudflare email-protection hashes rotate per request. Strip them before hashing."""
    s = raw or ""
    s = re.sub(r"email-protection#[0-9a-fA-F]+", "email-protection#HASH", s)
    s = re.sub(r'data-cfemail="[0-9a-fA-F]+"', 'data-cfemail="HASH"', s)
    return s


def _wayback_latest(host: str) -> dict | None:
    url = "https://web.archive.org/cdx/search/cdx?" + urllib.parse.urlencode(
        {
            "url": host,
            "output": "json",
            "limit": 1,
            "filter": "statuscode:200",
            "fl": "timestamp,original,statuscode,digest",
            "from": "2024",
            "fastLatest": "true",
        }
    )
    try:
        raw = fetch(url, timeout=20)
        rows = json.loads(raw.decode())
    except (OSError, json.JSONDecodeError, UnicodeDecodeError):
        return None
    if len(rows) < 2:
        return None
    ts, original, *_rest = rows[1]
    digest = rows[1][3] if len(rows[1]) > 3 else ""
    return {
        "timestamp": ts,
        "digest": digest,
        "url": f"https://web.archive.org/web/{ts}/{original}",
    }


def _wayback_save(url: str) -> dict | None:
    save = "https://web.archive.org/save/" + url
    req = urllib.request.Request(save, headers={"User-Agent": UA, "Accept": "text/html"})
    loc = ""
    try:
        with urllib.request.urlopen(req, timeout=90) as resp:
            loc = resp.headers.get("Content-Location") or resp.headers.get("Location") or resp.geturl() or ""
    except urllib.error.HTTPError as exc:
        loc = (exc.headers.get("Location") if exc.headers else None) or (exc.headers.get("Content-Location") if exc.headers else None) or ""
        if exc.code not in (301, 302, 303, 307, 308):
            loc = loc or ""
    except OSError:
        return None
    m = re.search(r"/web/(\d{14})/", loc or "")
    if not m:
        return None
    ts = m.group(1)
    return {"timestamp": ts, "url": f"https://web.archive.org/web/{ts}/{url}"}


def pmg_site_scan() -> tuple[list[dict], str]:
    """Watch www (the live site). Apex TLS is infrastructure, never a takedown."""
    state = load_state()
    hashes = state.get("hashes") or {}
    page = crawl_one_pmg()
    html = page.get("markdown") or ""
    digest = hashlib.sha256(_normalize_pmg_html(html).encode("utf-8", "replace")).hexdigest()[:24] if html else ""
    prev = hashes.get("pmg_site") or ""
    notes = [f"engine {page.get('engine')}"]
    out = []

    if page.get("success"):
        hashes["pmg_https"] = "up"
        notes.append("ONLINE www")
    else:
        err = page.get("error") or "fetch failed"
        notes.append("www fetch: " + err)
        hashes["pmg_https"] = "error"
        title = "www.privatemortgagegroup.com fetch failed — Hunter log (not a confirmed takedown)"
        row = _lead(source="pmg_site", url=PMG_URL, said=title, handoff_to="intel")
        out.append(row)
        handoff.to_intel(
            {
                "id": key_for("pmg_www_fetch", err[:80]),
                "title": title,
                "url": PMG_URL,
                "source": "PMG site watch",
                "query": PMG_WWW,
                "kind": "note",
            }
        )

    apex = ssl_snapshot(PMG_HOST)
    apex_err = (apex.get("error") or "").strip()
    if apex_err:
        hashes["pmg_apex_tls"] = apex_err.split("\n")[0][:180]
        notes.append("apex TLS infra (not a takedown)")
        if hashes.get("pmg_apex_logged") != "1":
            handoff.to_intel(
                {
                    "id": key_for("pmg_apex_tls", "infra"),
                    "title": "INFRASTRUCTURE — apex privatemortgagegroup.com TLS alert 80. www is online. Not a takedown.",
                    "url": PMG_APEX_URL,
                    "source": "PMG site watch",
                    "query": PMG_HOST,
                    "kind": "note",
                }
            )
            hashes["pmg_apex_logged"] = "1"
    else:
        hashes["pmg_apex_tls"] = "ok"

    saved = _wayback_save(PMG_URL)
    latest = saved or _wayback_latest(PMG_WWW)
    if latest:
        notes.append("wayback " + latest["timestamp"])
        hashes["pmg_wayback"] = latest["timestamp"]
        hashes["pmg_wayback_url"] = latest.get("url") or ""

    content_changed = bool(digest and prev and digest != prev)
    if digest:
        hashes["pmg_site"] = digest
    hashes["pmg_baseline_wayback"] = hashes.get("pmg_baseline_wayback") or BASELINE_WAYBACK
    state["hashes"] = hashes
    save_state(state)

    if content_changed:
        post = iso() >= NOTICE_AT
        title = (
            "POST-NOTICE MODIFICATION — www.privatemortgagegroup.com changed after 13:20 CST Nov 28 package delivery"
            if post
            else "www.privatemortgagegroup.com content changed"
        )
        row = _lead(source="pmg_site", url=PMG_URL, said=title, handoff_to="intel")
        out.append(row)
        handoff.to_intel(
            {
                "id": row["id"],
                "title": title,
                "url": PMG_URL,
                "source": "PMG site watch",
                "query": PMG_WWW,
                "kind": "alert",
                "markdown": html[:4000],
            }
        )
        ping = handoff.ping_ntfy("Facts Matter · PMG post-notice change" if post else "Facts Matter · PMG site change", title + " " + PMG_URL)
        notes.append(ping)
    elif not prev:
        notes.append("baseline hash stored")
    else:
        notes.append("no content change")
    return out, "; ".join(notes)


def crawl_one_pmg() -> dict:
    row = urllib_get(PMG_URL)
    if row.get("success"):
        return row
    rows = crawl_many([PMG_URL])
    return rows[0] if rows else {"url": PMG_URL, "success": False, "markdown": "", "error": "empty", "engine": ENGINE_NAME}


def pmg_domain_scan() -> tuple[list[dict], str]:
    state = load_state()
    hashes = state.get("hashes") or {}
    dns = dns_snapshot(PMG_HOST)
    cert = ssl_snapshot(PMG_WWW)
    apex = ssl_snapshot(PMG_HOST)
    names = crtsh_names(PMG_HOST)
    snap = {
        "ips": dns.get("ips") or [],
        "ssl_not_after": cert.get("not_after") or "",
        "ssl_issuer": cert.get("issuer") or "",
        "ssl_subject": cert.get("subject") or "",
        "subdomains": names[:40],
        "apex_tls": (apex.get("error") or "ok").split("\n")[0][:180],
    }
    blob = json.dumps(snap, sort_keys=True)
    digest = hashlib.sha256(blob.encode()).hexdigest()[:24]
    prev = hashes.get("pmg_domain") or ""
    notes = []
    if dns.get("error"):
        notes.append("dns " + dns["error"])
    if cert.get("error"):
        notes.append("www ssl " + cert["error"])
    if apex.get("error"):
        notes.append("apex TLS infra (not a takedown)")
        hashes["pmg_apex_tls"] = apex["error"].split("\n")[0][:180]
    notes.append(f"ips={len(snap['ips'])} sans={len(snap['subdomains'])}")
    out = []
    if prev and prev != digest:
        title = "privatemortgagegroup.com DNS/SSL/subdomain change"
        row = _lead(source="pmg_domain", url="https://" + PMG_HOST, said=title, handoff_to="intel")
        out.append(row)
        handoff.to_intel(
            {
                "id": row["id"],
                "title": title,
                "url": "https://" + PMG_HOST,
                "source": "PMG domain watch",
                "query": PMG_HOST,
                "kind": "alert",
                "markdown": blob,
            }
        )
        ping = handoff.ping_ntfy("Facts Matter · PMG domain change", title)
        notes.append(ping)
    elif not prev:
        notes.append("baseline stored")
    else:
        notes.append("no change")
    hashes["pmg_domain"] = digest
    hashes["pmg_domain_snap"] = snap
    state["hashes"] = hashes
    save_state(state)
    return out, "; ".join(notes)


def sec_edgar_scan() -> tuple[list[dict], str]:
    out = []
    notes = []
    js = urllib_get(EDGAR_JSON, timeout=25, headers={"User-Agent": EDGAR_UA, "Accept": "application/json"})
    if js.get("success"):
        try:
            data = json.loads(js["markdown"])
            recent = ((data.get("filings") or {}).get("recent") or {})
            forms = recent.get("form") or []
            acc = recent.get("accessionNumber") or []
            n = min(8, len(forms))
            notes.append(f"CIK 0001974172 forms={len(forms)}")
            for i in range(n):
                form = forms[i]
                accession = acc[i] if i < len(acc) else ""
                href = f"https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=0001974172"
                said = f"EDGAR {form} {accession}".strip()
                row = _lead(source="sec_edgar", url=href, said=said, extra=form, handoff_to="intel")
                out.append(row)
                handoff.to_intel(
                    {
                        "id": row["id"],
                        "title": said,
                        "url": href,
                        "source": "SEC EDGAR",
                        "query": "CIK 0001974172",
                        "kind": "alert",
                    }
                )
        except json.JSONDecodeError:
            notes.append("CIK JSON parse fail")
    else:
        notes.append("CIK JSON " + (js.get("error") or "fail"))
    pages = crawl_many(list(EDGAR_URLS))
    for page in pages:
        md = page.get("markdown") or ""
        if page.get("success") and _hit_blob(md):
            row = _lead(
                source="sec_edgar",
                url=page.get("url") or "",
                said=_clip(page.get("title") or md, 180),
                extra="GSMBS 2021-PJ8",
                handoff_to="intel",
            )
            out.append(row)
            handoff.to_intel(
                {
                    "id": row["id"],
                    "title": row["said"],
                    "url": row["url"],
                    "source": "SEC EDGAR",
                    "query": "GSMBS 2021-PJ8",
                    "kind": "alert",
                    "markdown": md[:4000],
                }
            )
        elif not page.get("success"):
            notes.append(page.get("error") or "edgar page fail")
    seen = set()
    uniq = []
    for row in out:
        if row["id"] in seen:
            continue
        seen.add(row["id"])
        uniq.append(row)
    return uniq, "; ".join(notes) or "ok"


def nmls_scan() -> tuple[list[dict], str]:
    out = []
    notes = []
    pages = crawl_many(list(NMLS_URLS))
    for page in pages:
        url = page.get("url") or NMLS_URL
        md = page.get("markdown") or ""
        if not page.get("success"):
            notes.append((url or "nmls") + ": " + (page.get("error") or "fail"))
            continue
        extra = "3013" if "3013" in url else "244917"
        row = _lead(
            source="nmls",
            url=url,
            said=_clip(page.get("title") or md, 220),
            extra=extra,
            handoff_to="intel",
        )
        if _hit_blob(md) or extra in md:
            out.append(row)
            handoff.to_intel(
                {
                    "id": row["id"],
                    "title": f"NMLS {extra} page",
                    "url": url,
                    "source": "NMLS Consumer Access",
                    "query": extra,
                    "kind": "alert",
                    "markdown": md[:4000],
                }
            )
            notes.append(f"{extra} engine {page.get('engine')}")
        else:
            notes.append(f"engine {page.get('engine')}; no {extra} text")
    return out, "; ".join(notes) or "ok"


def texas_sos_scan() -> tuple[list[dict], str]:
    url = "https://mycpa.cpa.state.tx.us/coa/"
    page = (crawl_many([url]) or [{}])[0]
    md = page.get("markdown") or ""
    notes = [f"engine {page.get('engine')}"]
    if not page.get("success"):
        return [], (page.get("error") or "sos fail")
    if "captcha" in md.lower() or "cloudflare" in md.lower():
        notes.append("bot wall — SOSDirect still the operator path")
        return [], "; ".join(notes)
    out = []
    for name in SOS_NAMES:
        if name.lower() in md.lower():
            row = _lead(source="texas_sos", url=url, said=f"Texas SOS page mentions {name}", extra=name, handoff_to="intel")
            out.append(row)
            handoff.to_intel(
                {
                    "id": row["id"],
                    "title": row["said"],
                    "url": url,
                    "source": "Texas SOS",
                    "query": name,
                    "kind": "alert",
                }
            )
    if not out:
        notes.append("landing page loaded; name search is a form")
    return out, "; ".join(notes)


def courtlistener_crawl_scan() -> tuple[list[dict], str]:
    urls = [
        "https://www.courtlistener.com/?q=" + urllib.parse.quote(term) + "&type=o"
        for term in COURT_CRAWL_TERMS
    ]
    pages = crawl_many(urls)
    out = []
    notes = []
    for term, page in zip(COURT_CRAWL_TERMS, pages):
        md = page.get("markdown") or ""
        if not page.get("success"):
            notes.append(f"{term}: {page.get('error') or 'fail'}")
            continue
        if not _hit_blob(md) and term.lower() not in md.lower():
            continue
        row = _lead(
            source="courtlistener",
            url=page.get("url") or "",
            said=f"{term} — {_clip(page.get('title') or md, 200)}",
            extra=term,
            handoff_to="legal",
        )
        out.append(row)
        handoff.to_intel(
            {
                "id": row["id"],
                "title": row["said"],
                "url": row["url"],
                "source": "CourtListener",
                "query": term,
                "kind": "legal_review",
                "legal_review": True,
                "markdown": md[:4000],
            }
        )
    return out, "; ".join(notes) or "ok"


def pacer_scan() -> tuple[list[dict], str]:
    return [], "skipped — PACER is a paid login system; CourtListener is the public docket path"
