"""Private OSINT dossiers. WAR_ROOM only. Do not publish home addresses or family.

Focused public-records profiler (OpenCorporates, EDGAR, CourtListener HTML,
Google News). Full desktop OSINT suites stay off this pass so household PII
does not land on Pages.
"""
from __future__ import annotations

import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parents[1]
ROOT = SCRIPTS.parents[1]
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

from common import UA, fetch, iso, load_colony_env  # noqa: E402
from crew.bus import (  # noqa: E402
    PRIVATE_CREW,
    clip,
    load_dashboard,
    push_event,
    save_dashboard,
    save_private,
    strip_pii,
)

load_colony_env()

OSINT_DIR = Path.home() / "WAR_ROOM" / "FACTS_MATTER_SECURITY" / "colony" / "osint"
HOME_RE = re.compile(
    r"\b\d{3,6}\s+[\w.'-]+\s+(street|st|road|rd|avenue|ave|drive|dr|lane|ln|court|ct|blvd|way|place|pl)\b[^,\n]{0,40}",
    re.I,
)
TARGETS = (
    {
        "id": "ussery",
        "name": "Carol L. Ussery",
        "queries": ("Carol L. Ussery", "CarolCorp Inc", "Private Mortgage Group LLC Texas"),
        "oc": "CarolCorp",
    },
    {
        "id": "zuetel",
        "name": "Nick Zuetel",
        "queries": ("Nick Zuetel", "Nicholas Zuetel Private Mortgage Group"),
        "oc": "Zuetel",
    },
    {
        "id": "sayre",
        "name": "Amy Sayre",
        "queries": ("Amy Sayre notary Texas", "Amy Sayre August REI"),
        "oc": "August REI",
    },
    {
        "id": "eggleston",
        "name": "James D. Eggleston Jr.",
        "queries": ("James D. Eggleston Jr Weatherford", "Eggleston King Davis LLP"),
        "oc": "PMG Fund Manager",
    },
)


def _get(url: str, timeout: int = 20) -> tuple[int, str]:
    try:
        raw = fetch(url, timeout=timeout).decode("utf-8", "replace")
        return 200, raw
    except urllib.error.HTTPError as exc:
        body = ""
        try:
            body = exc.read().decode("utf-8", "replace")
        except Exception:  # noqa: BLE001
            body = ""
        return exc.code, body
    except OSError as exc:
        return 0, type(exc).__name__


def news(query: str) -> list[dict]:
    url = "https://news.google.com/rss/search?" + urllib.parse.urlencode({"q": query, "hl": "en-US", "gl": "US", "ceid": "US:en"})
    status, raw = _get(url)
    if status != 200 or not raw:
        return []
    out = []
    try:
        root = ET.fromstring(raw)
    except ET.ParseError:
        return []
    for item in root.findall(".//item")[:6]:
        title = (item.findtext("title") or "").strip()
        link = (item.findtext("link") or "").strip()
        if title:
            out.append({"title": clip(title, 160), "url": link, "source": "news"})
    return out


def opencorporates(query: str) -> list[dict]:
    url = "https://api.opencorporates.com/v0.4/companies/search?" + urllib.parse.urlencode({"q": query, "jurisdiction_code": "us_tx", "per_page": 5})
    status, raw = _get(url)
    if status != 200:
        return [{"error": f"HTTP {status}", "query": query}]
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return []
    out = []
    for row in ((data.get("results") or {}).get("companies") or [])[:5]:
        co = (row or {}).get("company") or row or {}
        out.append(
            {
                "name": co.get("name") or "",
                "company_number": co.get("company_number") or "",
                "jurisdiction": co.get("jurisdiction_code") or "",
                "status": co.get("current_status") or "",
                "url": co.get("opencorporates_url") or "",
            }
        )
    return out


def courtlistener(query: str) -> dict:
    url = "https://www.courtlistener.com/?" + urllib.parse.urlencode({"q": query, "type": "r"})
    status, raw = _get(url)
    return {"status": status, "chars": len(raw), "walled": "captcha" in raw.lower()}


def redact(text: str) -> str:
    s = HOME_RE.sub("[street]", text or "")
    return strip_pii(s)


def profile(target: dict) -> dict:
    hits = []
    for q in target.get("queries") or []:
        hits.extend(news(q))
    oc = opencorporates(target.get("oc") or target["name"])
    cl = courtlistener(target["name"])
    dossier = {
        "id": target["id"],
        "name": target["name"],
        "updated": iso(),
        "news": hits[:12],
        "opencorporates": oc,
        "courtlistener": cl,
        "note": "Private intelligence. Do not publish home addresses or family members.",
    }
    return dossier


def write_dossier(doc: dict) -> Path:
    OSINT_DIR.mkdir(parents=True, exist_ok=True)
    os.chmod(OSINT_DIR, 0o700)
    path = OSINT_DIR / f"{doc['id']}.json"
    path.write_text(json.dumps(doc, indent=2))
    md = OSINT_DIR / f"{doc['id']}.md"
    lines = [
        f"# {doc['name']} — private dossier",
        "",
        f"Updated {doc['updated']}",
        "",
        "Do not publish home addresses or family members.",
        "",
        "## OpenCorporates (Texas)",
        "",
    ]
    for row in doc.get("opencorporates") or []:
        if row.get("error"):
            lines.append(f"- lookup error {row.get('error')}")
            continue
        lines.append(f"- {row.get('name')} {row.get('company_number')} {row.get('status')} {row.get('url')}")
    lines += ["", "## News", ""]
    for row in doc.get("news") or []:
        lines.append(f"- {redact(row.get('title') or '')} {row.get('url') or ''}")
    lines += ["", "## CourtListener probe", "", json.dumps(doc.get("courtlistener") or {}, indent=2), ""]
    md.write_text("\n".join(lines))
    return path


def run(*, use_llm: bool = False) -> dict:
    written = []
    for t in TARGETS:
        try:
            doc = profile(t)
            write_dossier(doc)
            written.append({"id": t["id"], "news": len(doc.get("news") or []), "oc": len(doc.get("opencorporates") or [])})
        except Exception as exc:  # noqa: BLE001
            written.append({"id": t["id"], "error": type(exc).__name__})
    save_private("osint-index.json", {"updated": iso(), "targets": written, "dir": str(OSINT_DIR)})
    dash = load_dashboard()
    dash.setdefault("upgrades", {})
    dash["upgrades"]["osint"] = {"status": "PRIVATE", "dossiers": len(written)}
    push_event(dash, "hunter", f"OSINT dossiers {len(written)} private", "scan")
    save_dashboard(dash)
    return {"ok": True, "dossiers": written, "public": False, "dir": "WAR_ROOM/.../colony/osint"}
