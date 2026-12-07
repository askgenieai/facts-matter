"""Guard Dog — watch target sites and DC-26-22025. Archives hashes. Alerts on scrub."""
from __future__ import annotations

import hashlib
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parents[1]
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

from common import UA, fetch, iso, load_colony_env, load_json  # noqa: E402
from crew.bus import (  # noqa: E402
    GUARD_LOG_PATH,
    GUARD_STATE_PATH,
    GUARD_TARGETS_PATH,
    SHOTS_DIR,
    clip,
    empty_guard,
    hash_id,
    load_book,
    load_crew_state,
    load_dashboard,
    operator_alert,
    push_event,
    save_dashboard,
    save_private,
    save_public,
)
from crew.llm import summarize  # noqa: E402

load_colony_env()

NOTICE_AT = "2026-11-28T19:20:00Z"
PMG_WWW = "https://www.privatemortgagegroup.com/"

DEFAULT_TARGETS = {
    "post_notice_after": NOTICE_AT,
    "sites": [
        {"id": "pmg_www", "url": PMG_WWW, "alert": "post_notice", "wayback": True},
        {"id": "nmls_244917", "url": "https://www.nmlsconsumeraccess.org/EntityDetails.aspx/INDIVIDUAL/244917", "alert": "change"},
        {"id": "nmls_2524161", "url": "https://www.nmlsconsumeraccess.org/EntityDetails.aspx/COMPANY/2524161", "alert": "change"},
        {"id": "ekd", "url": "https://ekdlaw.com/", "alert": "scrub"},
        {"id": "thompsoncoe", "url": "https://www.thompsoncoe.com/", "alert": "scrub"},
        {"id": "mccarthy", "url": "https://www.mccarthy-holthus.com/", "alert": "scrub"},
    ],
    "dockets": [
        {"id": "dc-26-22025", "query": "DC-26-22025", "courtlistener": True},
        {"id": "colbert-newrez", "query": "2:26-cv-00255 Colbert NewRez", "courtlistener": True},
        {"id": "murray-newrez", "query": "5:26-cv-00142 Murray NewRez", "courtlistener": True},
        {"id": "maletick-newrez", "query": "2:26-cv-00389 Maletick NewRez", "courtlistener": True},
        {"id": "alvarez-newrez", "query": "4:24-cv-03597 Alvarez NewRez", "courtlistener": True},
        {"id": "hodges-newrez", "query": "1:25-cv-10147 Hodges NewRez", "courtlistener": True},
    ],
}


def normalize_html(raw: str) -> str:
    s = raw or ""
    s = re.sub(r"email-protection#[0-9a-fA-F]+", "email-protection#HASH", s)
    s = re.sub(r'data-cfemail="[0-9a-fA-F]+"', 'data-cfemail="HASH"', s)
    s = re.sub(r"\d{10,}", "NUM", s)
    return s


def fingerprint(url: str) -> dict:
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
        return {"url": url, "ok": False, "status": 0, "error": type(exc).__name__, "hash": "", "length": 0, "title": ""}
    title_m = re.search(r"<title[^>]*>(.*?)</title>", raw, re.I | re.S)
    title = re.sub(r"\s+", " ", (title_m.group(1) if title_m else "")).strip()[:120]
    low = raw.lower()
    captcha = "captcha" in low or "cloudflare" in low and "challenge" in low
    digest = hashlib.sha256(normalize_html(raw).encode("utf-8", "replace")).hexdigest()[:24] if raw else ""
    return {
        "url": url,
        "ok": status == 200 and bool(raw),
        "status": status,
        "error": err,
        "hash": digest,
        "length": len(raw),
        "title": title,
        "captcha": captcha,
    }


def wayback_save(url: str) -> dict | None:
    save = "https://web.archive.org/save/" + url
    req = urllib.request.Request(save, headers={"User-Agent": UA, "Accept": "text/html"})
    loc = ""
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            loc = resp.headers.get("Content-Location") or resp.headers.get("Location") or resp.geturl() or ""
    except urllib.error.HTTPError as exc:
        loc = (exc.headers.get("Location") if exc.headers else None) or ""
    except OSError:
        return None
    m = re.search(r"/web/(\d{14})/", loc or "")
    if not m:
        return None
    ts = m.group(1)
    return {"timestamp": ts, "url": f"https://web.archive.org/web/{ts}/{url}"}


def courtlistener_docket(query: str) -> dict:
    token = (os.environ.get("COURTLISTENER_TOKEN") or "").strip()
    if not token:
        url = "https://www.courtlistener.com/?" + urllib.parse.urlencode({"q": query, "type": "r"})
        fp = fingerprint(url)
        return {"query": query, "keyed": False, "hash": fp.get("hash") or "", "status": fp.get("status"), "note": "unkeyed HTML"}
    url = "https://www.courtlistener.com/api/rest/v4/search/?" + urllib.parse.urlencode(
        {"q": query, "type": "r", "order_by": "dateFiled desc"}
    )
    try:
        raw = fetch(url, timeout=20, headers={"Authorization": f"Token {token}", "User-Agent": UA})
        data = json.loads(raw.decode())
        count = data.get("count")
        first = ((data.get("results") or [{}])[0] or {})
        blob = json.dumps({"count": count, "first": first.get("caseName") or first.get("absolute_url")})
        digest = hashlib.sha256(blob.encode()).hexdigest()[:24]
        return {"query": query, "keyed": True, "hash": digest, "count": count, "note": "ok"}
    except Exception as exc:  # noqa: BLE001
        return {"query": query, "keyed": True, "hash": "", "note": type(exc).__name__}


def maybe_alert_operator(text: str) -> str:
    """SMS Brad on scrub only. Recruiter outreach stays held."""
    return operator_alert(text, agent="guard", item="Guard Dog operator alert")


def run(*, use_llm: bool = True, alert: bool = True, wayback_on_change: bool = True) -> dict:
    targets = load_json(GUARD_TARGETS_PATH, DEFAULT_TARGETS) or DEFAULT_TARGETS
    state = load_book(GUARD_STATE_PATH, {"hashes": {}, "updated": ""})
    log = load_book(GUARD_LOG_PATH, empty_guard())
    hashes = dict(state.get("hashes") or {})
    events = list(log.get("events") or [])
    changes = 0
    alerts = 0
    pmg_status = "ONLINE — MONITORING"

    for site in targets.get("sites") or []:
        sid = site.get("id") or ""
        url = site.get("url") or ""
        if not sid or not url:
            continue
        fp = fingerprint(url)
        prev = hashes.get(sid) or {}
        prev_hash = prev.get("hash") or ""
        changed = bool(fp.get("hash") and prev_hash and fp["hash"] != prev_hash)
        first = not prev_hash
        if sid == "pmg_www":
            if not fp.get("ok"):
                pmg_status = "FETCH FAILED — not a confirmed takedown"
            else:
                pmg_status = "ONLINE — MONITORING"
        event = {
            "id": hash_id(sid, fp.get("hash") or "", iso()),
            "at": iso(),
            "site": sid,
            "url": url,
            "status": fp.get("status"),
            "hash": fp.get("hash") or "",
            "length": fp.get("length") or 0,
            "title": clip(fp.get("title") or "", 80),
            "captcha": bool(fp.get("captcha")),
            "kind": "baseline" if first else ("change" if changed else "ok"),
            "error": fp.get("error") or "",
        }
        if changed:
            changes += 1
            drop = prev.get("length") and fp.get("length") and fp["length"] < 0.6 * prev["length"]
            gone = prev.get("status") == 200 and fp.get("status") in {0, 404, 410}
            event["kind"] = "scrub" if (drop or gone) else "change"
            if wayback_on_change and site.get("wayback"):
                wb = wayback_save(url)
                if wb:
                    event["wayback"] = wb
            if alert and site.get("alert") in {"scrub", "post_notice", "change"}:
                if event["kind"] == "scrub" or (sid == "pmg_www" and site.get("alert") == "post_notice"):
                    msg = f"Guard Dog: {sid} {event['kind']} {url}"
                    event["operator"] = maybe_alert_operator(msg)
                    alerts += 1
        hashes[sid] = {"hash": fp.get("hash") or "", "status": fp.get("status"), "length": fp.get("length") or 0, "at": iso()}
        events.append(event)

    for docket in targets.get("dockets") or []:
        q = docket.get("query") or ""
        did = docket.get("id") or q
        snap = courtlistener_docket(q)
        prev = hashes.get(did) or {}
        changed = bool(snap.get("hash") and prev.get("hash") and snap["hash"] != prev["hash"])
        events.append(
            {
                "id": hash_id(did, snap.get("hash") or "", iso()),
                "at": iso(),
                "site": did,
                "url": "",
                "kind": "change" if changed else ("baseline" if not prev.get("hash") else "ok"),
                "hash": snap.get("hash") or "",
                "note": snap.get("note") or "",
            }
        )
        if changed:
            changes += 1
        hashes[did] = {"hash": snap.get("hash") or "", "at": iso()}

    state["hashes"] = hashes
    save_public(GUARD_STATE_PATH, state)
    log["events"] = events[-300:]
    log["checks"] = int(log.get("checks") or 0) + 1
    log["changes"] = int(log.get("changes") or 0) + changes
    log["alerts"] = int(log.get("alerts") or 0) + alerts
    log["pmg"] = pmg_status
    save_public(GUARD_LOG_PATH, log)
    save_private("guard_log.json", {"checks": log["checks"], "changes": changes, "pmg": pmg_status})

    dash = load_dashboard()
    dash["guard"] = {"last_run": iso(), "changes": changes, "alerts": alerts, "pmg": pmg_status}
    line = f"Guard Dog {changes} changes · PMG {pmg_status}"
    if use_llm and (changes or alerts):
        line = summarize("guard dog", {"changes": changes, "pmg": pmg_status, "alerts": alerts}) or line
        dash["llm"] = load_crew_state().get("gemini_model") or dash.get("llm") or ""
    push_event(dash, "guard", line, "alert" if changes else "scan")
    if changes:
        push_event(dash, "hunter", "Guard Dog change — rescan sources", "scan")
        push_event(dash, "analyst", "Guard Dog change — review captures", "scan")
        push_event(dash, "recruiter", "Guard Dog change — outreach still HELD", "hold")
        try:
            from crew.stamp import stamp_new

            stamp_new(limit=12)
        except Exception:  # noqa: BLE001
            pass
    extra = {}
    fast = os.environ.get("FACTS_MATTER_CREW_FAST") == "1"
    if not fast:
        try:
            from crew.clerks import run as clerks_run

            extra["clerks"] = clerks_run(alert=alert, use_llm=False)
        except Exception as exc:  # noqa: BLE001
            extra["clerks"] = {"ok": False, "error": type(exc).__name__}
        try:
            from crew.edgar import run as edgar_run

            extra["edgar"] = edgar_run(alert=alert, use_llm=False)
        except Exception as exc:  # noqa: BLE001
            extra["edgar"] = {"ok": False, "error": type(exc).__name__}
        if os.environ.get("GITHUB_ACTIONS") != "true":
            try:
                from crew.stamp import stamp_new

                extra["stamp"] = stamp_new(limit=8)
            except Exception as exc:  # noqa: BLE001
                extra["stamp"] = {"ok": False, "error": type(exc).__name__}
    dash = load_dashboard()
    dash["guard"] = {"last_run": iso(), "changes": changes, "alerts": alerts, "pmg": pmg_status}
    save_dashboard(dash)
    return {"ok": True, "changes": changes, "alerts": alerts, "pmg": pmg_status, "checks": log["checks"], "extra": extra}
