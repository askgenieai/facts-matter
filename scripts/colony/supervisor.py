#!/usr/bin/env python3
"""Facts Matter supervisor — inbound + court flags, 8am/8pm check-in.

No Crawl4AI. Safe to run on the 15-minute GitHub Actions watch job.
Immediate SMS: homeowner reply, new court filing, PMG post-notice change.
Status SMS: ops-brain check-in at 8am and 8pm CT (also called from ops-brain).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import ssl
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import (  # noqa: E402
    COLONY,
    HUNT_STATE_PATH,
    PUBLIC_PATH,
    UA,
    WAR_ROOM_COLONY,
    iso,
    load_colony_env,
    load_households_private,
    load_json,
    load_public,
    save_json,
)
from find_contacts import normalize_phone  # noqa: E402
import recruit  # noqa: E402
from tonight_watch import (  # noqa: E402
    list_conversations,
    phone_book,
    quo_get,
    quo_ready,
)

TZ = ZoneInfo("America/Chicago")
STATE_PATH = COLONY / "supervisor-state.json"
NOTICE_AT = "2026-11-28T19:20:00Z"
PMG_WWW = "https://www.privatemortgagegroup.com/"
PAGES_IP = "185.199.108.153"
REPO = os.environ.get("GITHUB_REPOSITORY") or "askgenieai/facts-matter"
CHECKIN_HOURS = {8, 20}

COURT_QUERIES = [
    "3:26-cv-03913",
    "DC-26-22025",
    "26-03117",
    "26-34868",
    "CarolCorp",
    '"PMG Fund I"',
    "Sykes (quiet title OR CarolCorp OR Ussery)",
]

SITE_PROBES = (
    ("factsmatter", "https://factsmatterproject.org/"),
    ("unsub", "https://factsmatterproject.org/unsubscribe/"),
    ("pmg", PMG_WWW),
    ("uwm", "https://www.uwm.com/"),
)


def now_ct() -> datetime:
    return datetime.now(TZ)


def default_state() -> dict:
    return {
        "updated": "",
        "inbound_ids": [],
        "court_ids": [],
        "alerted": [],
        "pmg_digest": "",
        "last_checkin": {},
        "note": "ids only — no phones, no message bodies, no household emails",
    }


def load_state() -> dict:
    data = load_json(STATE_PATH, default_state())
    for key, val in default_state().items():
        data.setdefault(key, val)
    data["inbound_ids"] = [str(x) for x in (data.get("inbound_ids") or [])][-500:]
    data["court_ids"] = [str(x) for x in (data.get("court_ids") or [])][-800:]
    data["alerted"] = [str(x) for x in (data.get("alerted") or [])][-200:]
    return data


def save_state(state: dict) -> None:
    state["updated"] = iso()
    state["inbound_ids"] = list(dict.fromkeys(state.get("inbound_ids") or []))[-500:]
    state["court_ids"] = list(dict.fromkeys(state.get("court_ids") or []))[-800:]
    state["alerted"] = list(dict.fromkeys(state.get("alerted") or []))[-200:]
    save_json(STATE_PATH, state)


def operator_phone() -> str:
    raw = (os.environ.get("FACTS_MATTER_OPERATOR_SMS") or "").strip()
    digits = "".join(ch for ch in raw if ch.isdigit())
    if len(digits) == 11 and digits.startswith("1"):
        return "+" + digits
    if len(digits) == 10:
        return "+1" + digits
    return raw if raw.startswith("+") else ""


def last4(phone: str) -> str:
    digits = "".join(ch for ch in str(phone or "") if ch.isdigit())
    return digits[-4:] if len(digits) >= 4 else ""


def sms_operator(body: str) -> str:
    text = (body or "").strip()[:450]
    dest = operator_phone()
    if not text:
        return "skip:empty"
    if not dest:
        return "skip:no-operator-sms"
    try:
        via = recruit.send_sms(dest, text)
        return via
    except Exception as exc:  # noqa: BLE001
        return f"fail:{exc}"


def already_alerted(state: dict, key: str) -> bool:
    return key in set(state.get("alerted") or [])


def mark_alerted(state: dict, key: str) -> None:
    rows = list(state.get("alerted") or [])
    rows.append(key)
    state["alerted"] = rows


def clip(text: str, n: int = 80) -> str:
    s = re.sub(r"\s+", " ", str(text or "")).strip()
    return s if len(s) <= n else s[: n - 1] + "…"


def http_probe(url: str, timeout: int = 20, ip: str | None = None) -> dict:
    parsed = urllib.parse.urlparse(url)
    headers = {"User-Agent": UA, "Accept": "text/html,application/json;q=0.8,*/*;q=0.5"}
    target = url
    ctx = ssl.create_default_context()
    if ip:
        path = parsed.path or "/"
        if parsed.query:
            path += "?" + parsed.query
        target = f"{parsed.scheme}://{ip}{path}"
        headers["Host"] = parsed.hostname or ""
        ctx.check_hostname = False
    req = urllib.request.Request(target, headers=headers, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
            body = resp.read()
            return {
                "ok": 200 <= int(resp.status) < 400,
                "status": int(resp.status),
                "bytes": len(body),
                "body": body,
                "error": "",
                "final": str(resp.geturl() or url),
            }
    except urllib.error.HTTPError as exc:
        try:
            body = exc.read()
        except Exception:
            body = b""
        return {
            "ok": False,
            "status": int(exc.code),
            "bytes": len(body or b""),
            "body": body or b"",
            "error": f"HTTP {exc.code}",
            "final": url,
        }
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "status": 0, "bytes": 0, "body": b"", "error": str(exc)[:160], "final": url}


def normalize_pmg_html(raw: str) -> str:
    s = raw or ""
    s = re.sub(r"email-protection#[0-9a-fA-F]+", "email-protection#HASH", s)
    s = re.sub(r'data-cfemail="[0-9a-fA-F]+"', 'data-cfemail="HASH"', s)
    return s


def watch_inbound(state: dict, sms: bool = True) -> dict:
    seen = set(state.get("inbound_ids") or [])
    households = list((load_households_private().get("households") or []))
    book = phone_book(households)
    skip = {normalize_phone(p) for p in recruit.operator_numbers() if normalize_phone(p)}
    skip.add(normalize_phone(operator_phone()))
    phone_id = (os.environ.get("QUO_FROM_NUMBER_ID") or "").strip()
    if not quo_ready() or not phone_id:
        return {"new": 0, "matched": 0, "unmatched": 0, "api": "not-ready", "flagged": []}
    params = {
        "direction": "incoming",
        "phoneNumberId": phone_id,
        "limit": 50,
        "createdAt[gte]": "2026-11-29T00:00:00Z",
    }
    status, data = quo_get("/messages", params, version="2026-03-30")
    incoming: list[dict] = []
    convos = 0
    if status == 200 and isinstance(data, dict):
        incoming = [r for r in (data.get("data") or []) if isinstance(r, dict)]
        api = "2026-messages"
    else:
        convos_list = list_conversations(phone_id)
        convos = len(convos_list)
        api = "v1-conversations"
        for conv in convos_list:
            for part in conv.get("participants") or []:
                phone = normalize_phone(str(part or ""))
                if phone and phone in book:
                    incoming.append(
                        {
                            "id": str(conv.get("id") or "") + ":" + phone[-4:],
                            "direction": "incoming",
                            "from": phone,
                            "createdAt": str(conv.get("lastActivityAt") or conv.get("updatedAt") or ""),
                            "_convo": True,
                        }
                    )
                    break
    matched = 0
    unmatched = 0
    flagged: list[dict] = []
    new_ids = 0
    for msg in incoming:
        direction = str(msg.get("direction") or "").lower()
        if direction not in ("incoming", "inbound") and not msg.get("_convo"):
            continue
        mid = str(msg.get("id") or "")
        if not mid:
            continue
        if mid in seen:
            continue
        seen.add(mid)
        new_ids += 1
        frm = normalize_phone(str(msg.get("from") or ""))
        if not frm or frm in skip:
            continue
        hid = book.get(frm) or ""
        if not hid:
            unmatched += 1
            continue
        matched += 1
        rec = {
            "household_id": hid,
            "last4": last4(frm),
            "message_id": mid,
            "at": str(msg.get("createdAt") or iso()),
        }
        flagged.append(rec)
        if sms:
            via = sms_operator(
                f"FACTS MATTER REPLY: household {hid} last4 {rec['last4']} via SMS. Open outreach-log."
            )
            rec["via"] = via
            mark_alerted(state, f"reply:{mid}")
    state["inbound_ids"] = list(seen)
    return {
        "new": new_ids,
        "matched": matched,
        "unmatched": unmatched,
        "conversations": convos,
        "api": api,
        "book": len(book),
        "flagged": [{"household_id": r["household_id"], "last4": r["last4"]} for r in flagged],
    }


def courtlistener_search(query: str, token: str) -> tuple[list[dict], str]:
    params = {"q": query, "type": "r", "order_by": "dateFiled desc"}
    url = "https://www.courtlistener.com/api/rest/v4/search/?" + urllib.parse.urlencode(params)
    headers = {"User-Agent": UA, "Accept": "application/json"}
    if token:
        headers["Authorization"] = f"Token {token}"
    req = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=25) as resp:
            data = json.loads(resp.read().decode("utf-8", "replace") or "{}")
    except urllib.error.HTTPError as exc:
        if exc.code == 403 and token:
            return [], f"v4 403"
        if exc.code in {401, 403}:
            v3 = "https://www.courtlistener.com/api/rest/v3/search/?" + urllib.parse.urlencode(
                {"q": query, "type": "o", "order_by": "dateFiled desc"}
            )
            try:
                req3 = urllib.request.Request(v3, headers={"User-Agent": UA, "Accept": "application/json"})
                with urllib.request.urlopen(req3, timeout=25) as resp:
                    data = json.loads(resp.read().decode("utf-8", "replace") or "{}")
            except Exception as exc3:  # noqa: BLE001
                return [], f"v3 {exc3}"[:80]
        else:
            return [], f"HTTP {exc.code}"
    except Exception as exc:  # noqa: BLE001
        return [], str(exc)[:80]
    out = []
    for row in (data.get("results") or [])[:8]:
        title = str(row.get("caseName") or row.get("snippet") or query)
        abs_url = str(row.get("absolute_url") or "")
        if abs_url.startswith("/"):
            abs_url = "https://www.courtlistener.com" + abs_url
        court = str(row.get("court") or row.get("court_id") or "")
        filed = str(row.get("dateFiled") or row.get("date_filed") or "")
        attorney = str(row.get("attorney") or row.get("representedBy") or "")
        cid = str(row.get("id") or row.get("docket_id") or abs_url or title)[:180]
        out.append(
            {
                "id": cid,
                "title": title,
                "url": abs_url,
                "court": court,
                "filed": filed,
                "who": clip(attorney, 60),
                "query": query,
            }
        )
    return out, "ok"


def watch_court(state: dict, sms: bool = True) -> dict:
    token = (os.environ.get("COURTLISTENER_TOKEN") or os.environ.get("COURTLISTENER_API_KEY") or "").strip()
    seen = set(state.get("court_ids") or [])
    first = not seen
    hits: list[dict] = []
    notes = []
    if not token:
        notes.append("CourtListener v4 needs COURTLISTENER_TOKEN")
    for query in COURT_QUERIES:
        rows, note = courtlistener_search(query, token)
        if note != "ok":
            notes.append(f"{query[:24]}:{note}")
        hits.extend(rows)
    new_rows = []
    for row in hits:
        key = str(row.get("id") or row.get("url") or row.get("title") or "")
        if not key or key in seen:
            continue
        seen.add(key)
        new_rows.append(row)
    state["court_ids"] = list(seen)
    flagged = []
    if first:
        return {
            "new": 0,
            "baseline": len(seen),
            "token": bool(token),
            "notes": notes[:4],
            "flagged": [],
        }
    for row in new_rows:
        who = row.get("who") or "filer n/a"
        line = clip(
            f"{row.get('title') or 'filing'} {row.get('court') or ''} {row.get('filed') or ''} by {who}",
            160,
        )
        flagged.append(line)
        if sms:
            via = sms_operator(f"FACTS MATTER FILING: {line}")
            mark_alerted(state, f"court:{row.get('id')}")
            row["via"] = via
    return {
        "new": len(new_rows),
        "baseline": 0,
        "token": bool(token),
        "notes": notes[:4],
        "flagged": flagged[:6],
    }


def watch_sites(state: dict, sms: bool = True) -> dict:
    out = {"probes": {}, "pmg": "unknown", "changed": []}
    for name, url in SITE_PROBES:
        ip = PAGES_IP if name in {"factsmatter", "unsub"} else None
        probe = http_probe(url, ip=ip)
        if not probe.get("ok") and name in {"factsmatter", "unsub"} and not ip:
            probe = http_probe(url, ip=PAGES_IP)
        out["probes"][name] = {
            "ok": bool(probe.get("ok")),
            "status": probe.get("status") or 0,
            "error": probe.get("error") or "",
        }
        if name == "pmg":
            if probe.get("ok"):
                html = (probe.get("body") or b"").decode("utf-8", "replace")
                digest = hashlib.sha256(normalize_pmg_html(html).encode("utf-8", "replace")).hexdigest()[:24]
                prev = str(state.get("pmg_digest") or "")
                hunt = load_json(HUNT_STATE_PATH, {})
                hunt_digest = str((hunt.get("hashes") or {}).get("pmg_site") or "")
                out["pmg"] = "online"
                out["pmg_digest"] = digest
                if prev and digest and digest != prev:
                    post = iso() >= NOTICE_AT
                    label = "POST-NOTICE PMG change" if post else "PMG content change"
                    out["changed"].append("pmg")
                    out["pmg"] = label
                    if sms and not already_alerted(state, f"pmg:{digest}"):
                        sms_operator(f"FACTS MATTER ALERT: {label}. www.privatemortgagegroup.com")
                        mark_alerted(state, f"pmg:{digest}")
                elif hunt_digest and digest and digest != hunt_digest and prev:
                    out["pmg"] = "hash drift vs hunt (not flagged)"
                if digest:
                    state["pmg_digest"] = digest
            else:
                err = str(probe.get("error") or "fetch failed")
                out["pmg"] = "www fetch failed — not a confirmed takedown"
                out["probes"]["pmg"]["error"] = err
    return out


def ops_health() -> dict:
    public = load_public()
    brain = public.get("ops_brain") or {}
    updated = str(brain.get("updated") or "")
    stale = False
    if updated:
        try:
            at = datetime.fromisoformat(updated.replace("Z", "+00:00"))
            stale = (datetime.now(timezone.utc) - at).total_seconds() > 14 * 3600
        except ValueError:
            stale = False
    run = last_ops_run()
    launch = launchagent_status()
    ok = (run.get("conclusion") in {"success", "", None} or run.get("status") == "in_progress") and not stale
    if run.get("conclusion") == "failure":
        ok = False
    return {
        "ok": ok,
        "stale": stale,
        "updated": updated,
        "schedule": brain.get("schedule") or "",
        "run_conclusion": run.get("conclusion") or "",
        "run_status": run.get("status") or "",
        "run_id": run.get("id") or "",
        "launchagent": launch,
    }


def last_ops_run() -> dict:
    token = (os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN") or "").strip()
    url = f"https://api.github.com/repos/{REPO}/actions/workflows/ops-brain.yml/runs?per_page=1"
    headers = {"User-Agent": UA, "Accept": "application/vnd.github+json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            data = json.loads(resp.read().decode("utf-8", "replace") or "{}")
    except Exception as exc:  # noqa: BLE001
        return {"error": str(exc)[:120]}
    rows = data.get("workflow_runs") or []
    if not rows:
        return {}
    row = rows[0]
    return {
        "id": str(row.get("id") or ""),
        "conclusion": str(row.get("conclusion") or ""),
        "status": str(row.get("status") or ""),
        "html": str(row.get("html_url") or ""),
    }


def launchagent_status() -> dict:
    if os.environ.get("GITHUB_ACTIONS") == "true" or sys.platform != "darwin":
        return {"checked": False}
    try:
        r = subprocess.run(
            ["launchctl", "print", "gui/501/com.factsmatter.ops-brain"],
            capture_output=True,
            text=True,
            timeout=8,
        )
    except (OSError, subprocess.TimeoutExpired):
        return {"checked": True, "loaded": False}
    text = (r.stdout or "") + (r.stderr or "")
    loaded = r.returncode == 0 and "Could not find" not in text
    if loaded:
        subprocess.run(
            ["launchctl", "bootout", "gui/501/com.factsmatter.ops-brain"],
            capture_output=True,
            text=True,
            timeout=8,
        )
        return {"checked": True, "loaded": True, "unloaded": True}
    return {"checked": True, "loaded": False}


def traffic_snapshot() -> dict:
    data = load_json(COLONY / "traffic-log.json", {})
    samples = data.get("samples") or []
    last = samples[-1] if samples else {}
    return {
        "unique_visitors": last.get("unique_visitors") or data.get("unique_visitors") or 0,
        "unique_last_hour": last.get("unique_last_hour") or 0,
        "today_pageviews": last.get("today_pageviews") or 0,
        "incoming_traffic": bool(data.get("incoming_traffic") or last.get("incoming_traffic")),
    }


def mail_snapshot() -> dict:
    state = load_json(COLONY / "ops-brain-state.json", {})
    counts = {"sent": 0, "delivered": 0, "bounced": 0, "failed": 0}
    for row in state.get("messages") or []:
        if row.get("status") == "sent":
            counts["sent"] += 1
        if row.get("status") == "failed":
            counts["failed"] += 1
        if row.get("delivered"):
            counts["delivered"] += 1
        if row.get("bounced"):
            counts["bounced"] += 1
    overlay = (load_public().get("ops_brain") or {})
    return {
        "sent": counts["sent"],
        "delivered": overlay.get("delivered") if overlay.get("delivered") is not None else counts["delivered"],
        "bounced": overlay.get("bounced") if overlay.get("bounced") is not None else counts["bounced"],
        "failed": counts["failed"],
        "gated": overlay.get("household_email_gated", True),
    }


def watch_brain(state: dict, sms: bool = True) -> dict:
    health = ops_health()
    if health.get("run_conclusion") == "failure":
        key = f"ops-fail:{health.get('run_id')}"
        if sms and health.get("run_id") and not already_alerted(state, key):
            sms_operator(
                "FACTS MATTER ALERT: ops-brain GitHub Action failed. Check Actions tab."
            )
            mark_alerted(state, key)
    if health.get("stale"):
        day = now_ct().strftime("%Y-%m-%d")
        key = f"ops-stale:{day}"
        if sms and not already_alerted(state, key):
            sms_operator("FACTS MATTER ALERT: ops-brain state older than 14h. Check GitHub Actions.")
            mark_alerted(state, key)
    if (health.get("launchagent") or {}).get("unloaded"):
        key = f"launchagent:{now_ct().strftime('%Y-%m-%d')}"
        if sms and not already_alerted(state, key):
            sms_operator("FACTS MATTER: unloaded leftover ops-brain LaunchAgent so jobs do not double-send.")
            mark_alerted(state, key)
    return health


def watch_once(sms_flags: bool = True) -> dict:
    load_colony_env()
    state = load_state()
    inbound = watch_inbound(state, sms=sms_flags)
    court = watch_court(state, sms=sms_flags)
    sites = watch_sites(state, sms=sms_flags)
    brain = watch_brain(state, sms=sms_flags)
    save_state(state)
    return {
        "at": iso(),
        "inbound": inbound,
        "court": court,
        "sites": sites,
        "brain": {
            "ok": brain.get("ok"),
            "stale": brain.get("stale"),
            "updated": brain.get("updated"),
            "run_conclusion": brain.get("run_conclusion"),
            "launchagent": brain.get("launchagent"),
        },
    }


def checkin_body(watch: dict, slot: str, mail: dict | None = None, traffic: dict | None = None) -> str:
    label = "8am" if slot == "morning" else "8pm"
    brain = watch.get("brain") or {}
    brain_bit = "OK"
    if brain.get("run_conclusion") == "failure":
        brain_bit = "FAIL"
    elif brain.get("stale"):
        brain_bit = "STALE"
    elif brain.get("ok") is False:
        brain_bit = "WARN"
    mail = mail or mail_snapshot()
    traffic = traffic or traffic_snapshot()
    inbound = watch.get("inbound") or {}
    court = watch.get("court") or {}
    sites = watch.get("sites") or {}
    probes = sites.get("probes") or {}
    replies = int(inbound.get("matched") or 0)
    reply_bit = f"{replies} new" if replies else "none"
    pmg = sites.get("pmg") or "n/a"
    fm = probes.get("factsmatter") or {}
    site_bit = "live" if fm.get("ok") else f"DOWN {fm.get('status') or fm.get('error') or '?'}"
    if sites.get("changed"):
        site_bit = "CHANGE " + ",".join(sites["changed"])
    court_new = int(court.get("new") or 0)
    if court_new and court.get("flagged"):
        court_bit = "NEW " + clip(court["flagged"][0], 70)
    elif not court.get("token"):
        court_bit = "no token; hunt 0"
    else:
        court_bit = "no new filings"
    return (
        f"FACTS MATTER {label}: "
        f"brain {brain_bit}. "
        f"email sent {mail['sent']} del {mail['delivered']} bounce {mail['bounced']} opens n/a. "
        f"visitors {traffic['unique_visitors']} hr {traffic['unique_last_hour']} pv {traffic['today_pageviews']}. "
        f"replies {reply_bit}. "
        f"PMG {clip(str(pmg), 28)}. "
        f"site {site_bit}. "
        f"court {court_bit}."
    )


def run_checkin(force: bool = False, slot: str | None = None) -> dict:
    load_colony_env()
    hour = now_ct().hour
    today = now_ct().strftime("%Y-%m-%d")
    if slot not in {"morning", "evening"}:
        if hour == 8:
            slot = "morning"
        elif hour == 20:
            slot = "evening"
        elif force:
            slot = "evening" if hour >= 14 else "morning"
        else:
            return {"skipped": True, "reason": f"hour {hour}"}
    preview = load_state()
    last = preview.setdefault("last_checkin", {})
    key = "morning" if slot == "morning" else "evening"
    if not force and last.get(key) == today:
        return {"skipped": True, "reason": f"{slot} already sent"}
    watch = watch_once(sms_flags=True)
    body = checkin_body(watch, slot)
    via = sms_operator(body)
    state = load_state()
    last = state.setdefault("last_checkin", {})
    if str(via).startswith("fail"):
        save_state(state)
        return {"sent": False, "via": via, "text": body, "watch": watch}
    last[key] = today
    state["last_checkin"] = last
    save_state(state)
    return {"sent": True, "via": via, "slot": slot, "text": body, "watch": watch}


def update_public_overlay(watch: dict) -> None:
    public = load_public()
    inbound = watch.get("inbound") or {}
    court = watch.get("court") or {}
    public["supervisor"] = {
        "live": True,
        "updated": iso(),
        "checkin": "8am+8pm CT",
        "watch": "15min inbound+court",
        "brain_ok": bool((watch.get("brain") or {}).get("ok")),
        "replies_matched": int(inbound.get("matched") or 0),
        "court_new": int(court.get("new") or 0),
        "pmg": (watch.get("sites") or {}).get("pmg") or "",
    }
    public["updated"] = iso()
    save_json(PUBLIC_PATH, public)


def parse_args(argv: list[str] | None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Facts Matter supervisor")
    p.add_argument("--watch", action="store_true", help="Inbound + court flags only")
    p.add_argument("--checkin", action="store_true", help="Send 8am/8pm status SMS")
    p.add_argument("--force", action="store_true")
    p.add_argument("--slot", choices=["morning", "evening"])
    p.add_argument("--no-sms", action="store_true")
    return p.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    load_colony_env()
    args = parse_args(argv)
    if args.checkin:
        result = run_checkin(force=args.force, slot=args.slot)
        if result.get("watch"):
            update_public_overlay(result["watch"])
        print(json.dumps({k: result.get(k) for k in ("sent", "skipped", "via", "slot", "reason", "text")}, indent=2)[:4000])
        return 0 if result.get("sent") or result.get("skipped") else 1
    watch = watch_once(sms_flags=not args.no_sms)
    update_public_overlay(watch)
    inbound = watch.get("inbound") or {}
    court = watch.get("court") or {}
    print(
        json.dumps(
            {
                "at": watch.get("at"),
                "inbound_new": inbound.get("new"),
                "inbound_matched": inbound.get("matched"),
                "unmatched": inbound.get("unmatched"),
                "court_new": court.get("new"),
                "court_baseline": court.get("baseline"),
                "pmg": (watch.get("sites") or {}).get("pmg"),
                "brain": watch.get("brain"),
                "flagged_replies": inbound.get("flagged") or [],
                "flagged_filings": court.get("flagged") or [],
            },
            indent=2,
        )[:4000]
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
