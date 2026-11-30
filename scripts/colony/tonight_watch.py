#!/usr/bin/env python3
"""Tonight watch: Cloudflare visitor counts + Quo inbound replies.

Public traffic-log.json stores timestamps and counts only. No IPs, cities,
phones, or message bodies. Inbound replies go on the private outreach log
as last4 + household_id. ENGAGED is set only on a matched homeowner reply.
"""
from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import (  # noqa: E402
    COLONY,
    PUBLIC_HOUSEHOLDS_PATH,
    PUBLIC_PATH,
    UA,
    WAR_ROOM_COLONY,
    bump_status,
    iso,
    load_colony_env,
    load_households_private,
    load_json,
    load_phone_index,
    load_public,
    save_households_private,
    save_json,
)
from find_contacts import normalize_phone, public_row, summarize  # noqa: E402
from recruit import operator_numbers, quo_headers, quo_ready  # noqa: E402

TRACK_CONFIG = Path.home() / "WAR_ROOM" / "FACTS_MATTER_SECURITY" / "track" / "config.json"
HITS_CACHE = TRACK_CONFIG.parent / "hits-cache.json"
WORKER_FALLBACK = "https://facts-matter-track.dear-pasta.workers.dev"
OUTREACH_LOG = WAR_ROOM_COLONY / "outreach-log.json"
TRAFFIC_LOG = COLONY / "traffic-log.json"
SPIKE_VISITORS = 10
HOUR_MS = 60 * 60 * 1000
LIVE_MS = 120 * 1000
NTFY_SINCE = "48h"


def last4(phone: str) -> str:
    digits = "".join(ch for ch in str(phone or "") if ch.isdigit())
    return digits[-4:] if len(digits) >= 4 else ""


def load_outreach() -> dict:
    data = load_json(OUTREACH_LOG, {"sends": []})
    if isinstance(data, list):
        return {"updated": iso(), "sent": 0, "failed": 0, "skipped": 0, "sends": data}
    data.setdefault("sends", [])
    return data


def save_outreach(data: dict) -> None:
    rows = list(data.get("sends") or [])
    data["updated"] = iso()
    data["sent"] = sum(1 for r in rows if r.get("status") == "sent")
    data["failed"] = sum(1 for r in rows if r.get("status") == "failed")
    data["skipped"] = sum(1 for r in rows if str(r.get("status") or "").startswith("skip"))
    data["inbound"] = sum(
        1
        for r in rows
        if str(r.get("type") or "").lower() in ("inbound", "reply")
        or str(r.get("status") or "").lower() in ("received", "inbound")
    )
    save_json(OUTREACH_LOG, data)


def unique_sent(rows: list[dict]) -> int:
    seen = set()
    n = 0
    for row in rows:
        if row.get("status") != "sent":
            continue
        key = str(row.get("to") or row.get("to_last4") or "")
        if key in seen:
            continue
        seen.add(key)
        n += 1
    return n


def texts_sent(rows: list[dict]) -> int:
    return sum(1 for row in rows if row.get("status") == "sent")


def unique_failed(rows: list[dict]) -> int:
    sent = {str(r.get("to") or r.get("to_last4") or "") for r in rows if r.get("status") == "sent"}
    failed = set()
    for row in rows:
        if row.get("status") != "failed":
            continue
        key = str(row.get("to") or row.get("to_last4") or "")
        if key and key not in sent:
            failed.add(key)
    return len(failed)


def phone_book(households: list[dict]) -> dict[str, str]:
    book: dict[str, str] = {}
    for h in households:
        hid = str(h.get("id") or "")
        if not hid:
            continue
        for person in h.get("people") or []:
            for row in person.get("phones") or []:
                raw = row.get("phone") if isinstance(row, dict) else row
                phone = normalize_phone(str(raw or ""))
                if phone and phone not in book:
                    book[phone] = hid
    for phone, hid in load_phone_index().items():
        book.setdefault(phone, hid)
    return book


def tally_outreach(data: dict, households: list[dict]) -> dict:
    rows = list(data.get("sends") or [])
    sent = unique_sent(rows)
    failed = unique_failed(rows)
    contacted = sum(1 for h in households if (h.get("status") or "") in ("CONTACTED", "DELIVERED", "ENGAGED", "ACTIVE"))
    engaged = sum(1 for h in households if (h.get("status") or "") in ("ENGAGED", "ACTIVE"))
    total = len(households) or 35
    inbound = sum(
        1
        for r in rows
        if str(r.get("type") or "").lower() in ("inbound", "reply")
        or str(r.get("status") or "").lower() in ("received", "inbound")
    )
    return {
        "sms_sent": max(texts_sent(rows), sent),
        "sms_failed": failed,
        "household_queued": total,
        "household_sent": contacted,
        "not_reached": max(0, total - contacted),
        "engaged": engaged,
        "inbound": inbound,
    }


def empty_sample() -> dict:
    return {
        "at": iso(),
        "live": 0,
        "today_pageviews": 0,
        "unique_visitors": 0,
        "unique_last_hour": 0,
        "pageviews_last_hour": 0,
        "ok": False,
    }


def worker_base(cfg: dict) -> str:
    url = str(cfg.get("worker_url") or cfg.get("track_url") or WORKER_FALLBACK).strip()
    return url.rstrip("/")


def ntfy_topic_url(cfg: dict) -> str:
    url = worker_base(cfg)
    for suffix in ("/json", "/hit", "/admin", "/api"):
        if url.endswith(suffix):
            url = url[: -len(suffix)]
    return url.rstrip("/")


def http_text(url: str, headers: dict, timeout: int = 30) -> tuple[int, str, str]:
    req = urllib.request.Request(url, headers=headers, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, resp.read().decode("utf-8", "replace"), ""
    except urllib.error.HTTPError as exc:
        body = ""
        try:
            body = exc.read().decode("utf-8", "replace")[:240]
        except Exception:
            body = ""
        return exc.code, "", body or str(exc.code)
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        return 0, "", str(exc)[:160]


def parse_ntfy_body(raw: str) -> list[dict]:
    text = (raw or "").strip()
    if not text:
        return []
    if text.startswith("["):
        try:
            data = json.loads(text)
        except json.JSONDecodeError:
            return []
        return [row for row in data if isinstance(row, dict)]
    rows: list[dict] = []
    for line in text.splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            row = json.loads(line)
        except json.JSONDecodeError:
            continue
        if isinstance(row, dict):
            rows.append(row)
    return rows


def load_hits_cache() -> dict:
    data = load_json(HITS_CACHE, {"updated": None, "hits": [], "seen_ids": []})
    data.setdefault("hits", [])
    data.setdefault("seen_ids", [])
    return data


def save_hits_cache(data: dict) -> None:
    data["updated"] = iso()
    hits = list(data.get("hits") or [])
    if len(hits) > 2500:
        hits = hits[-2500:]
    seen = [str(x) for x in (data.get("seen_ids") or []) if x]
    if len(seen) > 4000:
        seen = seen[-4000:]
    data["hits"] = hits
    data["seen_ids"] = seen
    save_json(HITS_CACHE, data)


def cache_hit_from_ntfy(row: dict) -> dict | None:
    if str(row.get("event") or "") != "message":
        return None
    nid = str(row.get("id") or "").strip()
    raw_msg = row.get("message")
    payload: dict = {}
    if isinstance(raw_msg, dict):
        payload = raw_msg
    else:
        try:
            parsed = json.loads(str(raw_msg or ""))
            if isinstance(parsed, dict):
                payload = parsed
        except json.JSONDecodeError:
            return None
    event = str(payload.get("event") or "pageview").strip() or "pageview"
    if event in ("probe",):
        return None
    vid = str(payload.get("vid") or "").strip()
    sid = str(payload.get("sid") or "").strip()
    path = str(payload.get("path") or "").split("?")[0].strip()[:400]
    t = payload.get("t")
    try:
        t = int(t)
    except (TypeError, ValueError):
        t = int(row.get("time") or 0) * 1000
    if t < 10_000_000_000:
        t = t * 1000
    if t <= 0:
        return None
    return {
        "id": nid,
        "t": t,
        "event": event,
        "vid": vid,
        "sid": sid,
        "path": path,
    }


def sample_from_hits(hits: list[dict], now_ms: int) -> dict:
    sample = empty_sample()
    cutoff = now_ms - HOUR_MS
    live_cut = now_ms - LIVE_MS
    today_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    today_ms = int(today_start.timestamp() * 1000)
    hour_ids: set[str] = set()
    all_ids: set[str] = set()
    live_ids: set[str] = set()
    pageviews_hour = 0
    today = 0
    for hit in hits:
        if not isinstance(hit, dict):
            continue
        try:
            t = int(hit.get("t") or 0)
        except (TypeError, ValueError):
            continue
        event = str(hit.get("event") or "pageview")
        vid = str(hit.get("vid") or "").strip()
        sid = str(hit.get("sid") or "").strip()
        key = vid or sid
        if key:
            all_ids.add(key)
        if t >= live_cut and key:
            live_ids.add(key)
        if event == "pageview" and t >= today_ms:
            today += 1
        if t < cutoff:
            continue
        if event == "pageview":
            pageviews_hour += 1
        if key:
            hour_ids.add(key)
    sample.update(
        {
            "ok": True,
            "live": len(live_ids),
            "today_pageviews": today,
            "unique_visitors": len(all_ids),
            "unique_last_hour": len(hour_ids),
            "pageviews_last_hour": pageviews_hour,
        }
    )
    return sample


def ntfy_sample(cfg: dict) -> dict:
    sample = empty_sample()
    topic_url = ntfy_topic_url(cfg)
    if "ntfy.sh" not in topic_url:
        sample["error"] = "no-ntfy-topic"
        return sample
    status, raw, err = http_text(
        f"{topic_url}/json?poll=1&since={NTFY_SINCE}",
        {"Accept": "application/x-ndjson, application/json", "User-Agent": UA},
        timeout=30,
    )
    if status != 200:
        sample["error"] = f"http-{status}" if status else "unreachable"
        if err and "http-" not in sample["error"]:
            sample["error"] = "unreachable"
        return sample
    cache = load_hits_cache()
    seen = {str(x) for x in (cache.get("seen_ids") or []) if x}
    hits = [h for h in (cache.get("hits") or []) if isinstance(h, dict)]
    for row in parse_ntfy_body(raw):
        rec = cache_hit_from_ntfy(row)
        if rec is None:
            continue
        nid = rec.get("id") or ""
        if nid and nid in seen:
            continue
        if nid:
            seen.add(nid)
        hits.append({k: rec[k] for k in ("t", "event", "vid", "sid", "path")})
    cache["hits"] = hits
    cache["seen_ids"] = list(seen)
    save_hits_cache(cache)
    now_ms = int(datetime.now(timezone.utc).timestamp() * 1000)
    return sample_from_hits(hits, now_ms)


def http_json(url: str, headers: dict, timeout: int = 30) -> tuple[int, dict | list | None, str]:
    req = urllib.request.Request(url, headers=headers, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", "replace")
            try:
                return resp.status, json.loads(raw), ""
            except json.JSONDecodeError:
                return resp.status, None, "not-json"
    except urllib.error.HTTPError as exc:
        body = ""
        try:
            body = exc.read().decode("utf-8", "replace")[:240]
        except Exception:
            body = ""
        return exc.code, None, body or str(exc.code)
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        return 0, None, str(exc)[:160]


def cloudflare_sample(cfg: dict) -> dict:
    token = str(cfg.get("admin_token") or os.environ.get("FACTS_MATTER_TRACK_TOKEN") or "").strip()
    sample = empty_sample()
    if not token:
        sample["error"] = "no-admin-token"
        return sample
    base = worker_base(cfg)
    status, data, err = http_json(
        f"{base}/api?format=json",
        {
            "Accept": "application/json",
            "x-admin-token": token,
            "User-Agent": UA,
        },
    )
    if status != 200 or not isinstance(data, dict):
        sample["error"] = f"http-{status}" if status else "unreachable"
        if err and "http-" not in sample["error"]:
            sample["error"] = "unreachable"
        return sample
    now_ms = int(data.get("now") or datetime.now(timezone.utc).timestamp() * 1000)
    hits = [h for h in (data.get("hits") or []) if isinstance(h, dict)]
    computed = sample_from_hits(hits, now_ms)
    computed["live"] = int(data.get("liveCount") or computed["live"])
    computed["today_pageviews"] = int(data.get("today") or computed["today_pageviews"])
    computed["unique_visitors"] = int(data.get("uniqueIps") or computed["unique_visitors"])
    return computed


def visitor_sample() -> dict:
    cfg = load_json(TRACK_CONFIG, {})
    url = worker_base(cfg)
    if "ntfy.sh" in url:
        return ntfy_sample(cfg)
    return cloudflare_sample(cfg)


def load_traffic() -> dict:
    data = load_json(
        TRAFFIC_LOG,
        {"updated": None, "incoming_traffic": False, "spike_threshold": SPIKE_VISITORS, "samples": []},
    )
    data.setdefault("samples", [])
    data.setdefault("spike_threshold", SPIKE_VISITORS)
    return data


def incoming_from_log(samples: list[dict], latest: dict) -> bool:
    if int(latest.get("unique_last_hour") or 0) > SPIKE_VISITORS:
        return True
    latest_at = latest.get("at") or ""
    try:
        latest_dt = datetime.fromisoformat(str(latest_at).replace("Z", "+00:00"))
    except ValueError:
        return False
    window = latest_dt - timedelta(hours=1)
    # 30-min polls can land a few seconds after the exact hour; without slack
    # unique_then jumps to the 90-min sample and a dead hour still looks like a spike.
    slack = timedelta(minutes=5)
    unique_then = None
    for row in samples:
        try:
            at = datetime.fromisoformat(str(row.get("at") or "").replace("Z", "+00:00"))
        except ValueError:
            continue
        if at <= window + slack:
            unique_then = int(row.get("unique_visitors") or 0)
    if unique_then is None:
        return False
    return int(latest.get("unique_visitors") or 0) - unique_then > SPIKE_VISITORS


def append_traffic(sample: dict) -> dict:
    log = load_traffic()
    public_sample = {
        "at": sample["at"],
        "live": int(sample.get("live") or 0),
        "today_pageviews": int(sample.get("today_pageviews") or 0),
        "unique_visitors": int(sample.get("unique_visitors") or 0),
        "unique_last_hour": int(sample.get("unique_last_hour") or 0),
        "pageviews_last_hour": int(sample.get("pageviews_last_hour") or 0),
        "ok": bool(sample.get("ok")),
    }
    if sample.get("error"):
        public_sample["error"] = str(sample["error"])
    samples = list(log.get("samples") or [])
    incoming = incoming_from_log(samples, public_sample) if public_sample["ok"] else False
    public_sample["incoming_traffic"] = incoming
    samples.append(public_sample)
    if len(samples) > 96:
        samples = samples[-96:]
    log["samples"] = samples
    log["updated"] = sample["at"]
    log["incoming_traffic"] = incoming
    log["spike_threshold"] = SPIKE_VISITORS
    log["latest"] = {
        "at": public_sample["at"],
        "live": public_sample["live"],
        "unique_visitors": public_sample["unique_visitors"],
        "unique_last_hour": public_sample["unique_last_hour"],
        "today_pageviews": public_sample["today_pageviews"],
    }
    save_json(TRAFFIC_LOG, log)
    return log


def quo_get(path: str, params: dict | None = None, version: str | None = None) -> tuple[int, dict | None]:
    load_colony_env()
    key = (os.environ.get("QUO_API_KEY") or "").strip()
    if not key:
        return 0, None
    base = (os.environ.get("QUO_API_BASE") or "https://api.quo.com/v1").rstrip("/")
    if version == "2026-03-30":
        url = "https://api.quo.com" + path
    else:
        url = base + path
    if params:
        url += "?" + urllib.parse.urlencode(params, doseq=True)
    headers = quo_headers(key)
    if version:
        headers["Quo-Api-Version"] = version
    status, data, _err = http_json(url, headers)
    if isinstance(data, dict):
        return status, data
    return status, None


def list_conversations(phone_id: str) -> list[dict]:
    out: list[dict] = []
    page = None
    for _ in range(12):
        params: dict = {"maxResults": 100, "phoneNumbers": phone_id}
        if page:
            params["pageToken"] = page
        status, data = quo_get("/conversations", params)
        if status != 200 or not data:
            break
        rows = data.get("data") or []
        out.extend(r for r in rows if isinstance(r, dict))
        page = data.get("nextPageToken") or data.get("nextCursor")
        if not page or not rows:
            break
    return out


def list_incoming_2026(phone_id: str, after: str) -> list[dict]:
    params = {
        "direction": "incoming",
        "phoneNumberId": phone_id,
        "limit": 50,
        "createdAt[gte]": after,
    }
    status, data = quo_get("/messages", params, version="2026-03-30")
    if status != 200 or not data:
        return []
    return [r for r in (data.get("data") or []) if isinstance(r, dict)]


def messages_for_participant(phone_id: str, participant: str, after: str) -> list[dict]:
    params = {
        "phoneNumberId": phone_id,
        "participants": participant,
        "maxResults": 20,
        "createdAfter": after,
    }
    status, data = quo_get("/messages", params)
    if status != 200 or not data:
        return []
    return [r for r in (data.get("data") or []) if isinstance(r, dict)]


def last_outbound_at(rows: list[dict], hid: str) -> str:
    latest = ""
    for row in rows:
        if row.get("household_id") != hid:
            continue
        if row.get("status") != "sent":
            continue
        at = str(row.get("at") or "")
        if at > latest:
            latest = at
    return latest or "2026-11-29T00:00:00Z"


def pull_inbound(households: list[dict], outreach: dict) -> dict:
    rows = list(outreach.get("sends") or [])
    seen_ids = {str(r.get("message_id") or "") for r in rows if r.get("message_id")}
    book = phone_book(households)
    skip = {normalize_phone(p) for p in operator_numbers() if normalize_phone(p)}
    phone_id = (os.environ.get("QUO_FROM_NUMBER_ID") or "").strip()
    after = "2026-11-29T00:00:00Z"
    incoming: list[dict] = []
    convos = 0
    unmatched = 0
    if not quo_ready() or not phone_id:
        return {"new": 0, "conversations": 0, "unmatched": 0, "api": "not-ready"}

    incoming = list_incoming_2026(phone_id, after)
    api = "2026-messages" if incoming or incoming == [] else "none"
    if not incoming:
        convos_list = list_conversations(phone_id)
        convos = len(convos_list)
        api = "v1-conversations"
        by_hid_activity: dict[str, str] = {}
        for conv in convos_list:
            parts = conv.get("participants") or []
            hid = ""
            part = ""
            for p in parts:
                phone = normalize_phone(str(p or ""))
                if phone and phone in book:
                    hid = book[phone]
                    part = phone
                    break
            if not hid or not part:
                continue
            activity = str(conv.get("lastActivityAt") or conv.get("updatedAt") or "")
            if activity > by_hid_activity.get(hid, ""):
                by_hid_activity[hid] = activity
            last_sent = last_outbound_at(rows, hid)
            if activity and last_sent and activity <= last_sent:
                continue
            for msg in messages_for_participant(phone_id, part, after):
                incoming.append(msg)

    new_rows = 0
    engaged_ids: set[str] = set()
    houses_by_id = {h.get("id"): h for h in households}
    for msg in incoming:
        direction = str(msg.get("direction") or "").lower()
        if direction not in ("incoming", "inbound"):
            continue
        mid = str(msg.get("id") or "")
        if mid and mid in seen_ids:
            continue
        frm = normalize_phone(str(msg.get("from") or ""))
        if not frm or frm in skip:
            continue
        hid = book.get(frm) or ""
        if not hid:
            unmatched += 1
            continue
        house = houses_by_id.get(hid)
        if house is None:
            unmatched += 1
            continue
        rec = {
            "at": str(msg.get("createdAt") or iso()),
            "household_id": hid,
            "role": "homeowner",
            "to_last4": last4(frm),
            "type": "inbound",
            "via": "quo",
            "status": "received",
            "channel": "sms",
            "note": "homeowner reply",
            "message_id": mid,
        }
        rows.append(rec)
        seen_ids.add(mid)
        new_rows += 1
        house["status"] = bump_status(house.get("status"), "ENGAGED")
        engaged_ids.add(hid)
    outreach["sends"] = rows
    if new_rows:
        save_outreach(outreach)
        save_households_private({"households": households, "summary": summarize(households)})
        save_json(
            PUBLIC_HOUSEHOLDS_PATH,
            {
                "updated": iso(),
                "summary": summarize(households),
                "households": [public_row(h) for h in households],
            },
        )
    return {
        "new": new_rows,
        "conversations": convos,
        "unmatched": unmatched,
        "engaged_new": len(engaged_ids),
        "api": api,
        "incoming_seen": len(incoming),
    }


def persist_overlay(tally: dict, traffic: dict, inbound: dict) -> None:
    public = load_public()
    rec = public.get("recruiter") or {}
    rec["sent"] = int(tally["household_sent"])
    rec["household_sent"] = int(tally["household_sent"])
    rec["household_queued"] = int(tally["household_queued"])
    rec["sms_sent"] = max(int(tally["sms_sent"]), int(rec.get("sms_sent") or 0))
    rec["sms_failed"] = int(tally["sms_failed"])
    rec["send_armed"] = True
    rec["quo_ready"] = True
    rec["status"] = "ARMED and SENDING"
    rec["channels"] = {"email": False, "text": True, "voice": False}
    rec["channels_active"] = ["TEXT (Quo)"]
    rec["channels_pending"] = ["EMAIL (Twilio Email wired — live send gated)", "VOICE (Twilio not wired)"]
    rec["email_wired"] = True
    rec["email_live"] = False
    rec["smtp_ready"] = False
    rec["twilio_ready"] = False
    public["recruiter"] = rec
    public["war_room"] = {"status": "ACTIVE"}
    latest = traffic.get("latest") or {}
    public["traffic"] = {
        "incoming": bool(traffic.get("incoming_traffic")),
        "last_check": traffic.get("updated") or iso(),
        "unique_visitors": int(latest.get("unique_visitors") or 0),
        "unique_last_hour": int(latest.get("unique_last_hour") or 0),
        "live": int(latest.get("live") or 0),
        "today_pageviews": int(latest.get("today_pageviews") or 0),
    }
    skip = public.get("skip_trace") or {}
    skip["sms_sent"] = int(tally["sms_sent"])
    skip["sms_failed"] = int(tally["sms_failed"])
    public["skip_trace"] = skip
    houses = load_households_private().get("households") or []
    summary = summarize(houses) if houses else (public.get("households") or {})
    public["households"] = summary
    public["updated"] = iso()
    save_json(PUBLIC_PATH, public)


def main() -> int:
    load_colony_env()
    outreach = load_outreach()
    private = load_households_private()
    households = list(private.get("households") or [])
    sample = visitor_sample()
    traffic = append_traffic(sample)
    inbound = pull_inbound(households, outreach)
    households = list(load_households_private().get("households") or households)
    tally = tally_outreach(load_outreach(), households)
    persist_overlay(tally, traffic, inbound)
    incoming = bool(traffic.get("incoming_traffic"))
    print(
        "watch",
        json.dumps(
            {
                "traffic_ok": bool(sample.get("ok")),
                "traffic_error": sample.get("error") or "",
                "unique_visitors": tally_safe(traffic),
                "unique_last_hour": int((traffic.get("latest") or {}).get("unique_last_hour") or 0),
                "live": int((traffic.get("latest") or {}).get("live") or 0),
                "today_pageviews": int((traffic.get("latest") or {}).get("today_pageviews") or 0),
                "incoming_traffic": incoming,
                "sms_sent": tally["sms_sent"],
                "sms_failed": tally["sms_failed"],
                "contacted": tally["household_sent"],
                "queued": tally["household_queued"],
                "not_reached": tally["not_reached"],
                "engaged": tally["engaged"],
                "inbound_total": tally["inbound"],
                "inbound_new": inbound.get("new") or 0,
                "quo_api": inbound.get("api") or "",
                "conversations": inbound.get("conversations") or 0,
                "unmatched_inbound": inbound.get("unmatched") or 0,
            }
        ),
    )
    if incoming or int(inbound.get("new") or 0) > 0:
        print("ACTION_REQUIRED: overlay changed — incoming_traffic or new ENGAGED")
    return 0


def tally_safe(traffic: dict) -> int:
    return int((traffic.get("latest") or {}).get("unique_visitors") or 0)


if __name__ == "__main__":
    raise SystemExit(main())
