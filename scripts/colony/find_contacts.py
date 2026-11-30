#!/usr/bin/env python3
"""Contact Finder — build a contact web around the 35 Find Your Name households.

Public sources only. Emails and phones stay in private-households.json.
People-search aggregators are captcha-walled from this host; search URLs
are still generated for the operator pack. Texas voter lookup needs DOB/SSN
and is not used.
"""
from __future__ import annotations

import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import budget
from common import (
    CANONICAL,
    HOMEOWNERS_PATH,
    PUBLIC_HOUSEHOLDS_PATH,
    PUBLIC_PATH,
    UA,
    WAR_ROOM_COLONY,
    bump_status,
    folder_url,
    iso,
    load_colony_env,
    load_households_private,
    load_json,
    load_public,
    load_visits,
    now,
    save_households_private,
    save_json,
    write_admin_desk,
    load_private_leads,
)

EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")
SKIP_EMAIL = (
    "example.com",
    "sentry.io",
    "wixpress",
    "wordpress",
    "github.com",
    "microsoft.com",
    "bing.com",
    "duckduckgo.com",
    "google.com",
    "cloudflare",
    "schema.org",
    "w3.org",
)
CHANNELS = (
    "homeowner_email",
    "co_owner_email",
    "family_email",
    "homeowner_sms",
    "co_owner_sms",
    "family_sms",
    "facebook_dm",
    "linkedin_dm",
    "instagram_dm",
    "nextdoor_dm",
    "employer",
    "physical_mail",
)


def clean_name(raw: str) -> tuple[str, list[str]]:
    text = re.sub(r"\s*\(OCR\)\s*", " ", raw or "", flags=re.I)
    text = re.sub(r"\s+", " ", text).strip(" /")
    aliases = [p.strip() for p in re.split(r"\s*/\s*", text) if p.strip()]
    primary = aliases[0] if aliases else text
    return primary, aliases


def last_name(name: str) -> str:
    bits = re.split(r"[\s\-]+", name.strip())
    skip = {"de", "del", "da", "la", "las", "los", "y", "van", "von"}
    while len(bits) > 1 and bits[-1].lower() in skip:
        bits.pop()
    return bits[-1] if bits else name


def street_bits(address: str) -> tuple[str, str]:
    m = re.match(r"\s*(\d+)\s+([A-Za-z0-9]+)", address or "")
    if not m:
        return "", ""
    return m.group(1), m.group(2)


def search_urls(name: str, city: str, address: str) -> dict:
    q_name = urllib.parse.quote(name)
    q_city = urllib.parse.quote(f"{city}, TX")
    q_both = urllib.parse.quote(f"{name} {city} TX")
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    city_slug = re.sub(r"[^a-z0-9]+", "-", (city or "texas").lower()).strip("-")
    return {
        "truepeoplesearch": f"https://www.truepeoplesearch.com/results?name={q_name}&citystatezip={q_city}",
        "fastpeoplesearch": f"https://www.fastpeoplesearch.com/name/{slug}_{city_slug}-tx",
        "thatsthem": f"https://thatsthem.com/name/{urllib.parse.quote(name.replace(' ', '-'))}/{urllib.parse.quote((city or 'Dallas') + '-TX')}",
        "whitepages": f"https://www.whitepages.com/name/{urllib.parse.quote(name.replace(' ', '-'))}/{urllib.parse.quote(city or 'Dallas')}-TX",
        "facebook": f"https://www.facebook.com/search/people/?q={q_both}",
        "linkedin": f"https://www.linkedin.com/search/results/people/?keywords={q_both}",
        "instagram": f"https://www.instagram.com/explore/search/keyword/?q={q_name}",
        "nextdoor": f"https://nextdoor.com/search/?query={q_both}",
        "bing_email": f"https://www.bing.com/search?q={urllib.parse.quote(chr(34)+name+chr(34)+' '+ (city or '') + ' email')}",
        "dcad": "https://www.dallascad.org/SearchOwner.aspx",
        "address_query": f"https://www.bing.com/search?q={urllib.parse.quote(chr(34)+(address or '')+chr(34))}",
    }


def person_card(name: str, role: str, city: str, address: str) -> dict:
    primary, aliases = clean_name(name)
    return {
        "role": role,
        "name": primary,
        "aliases": aliases,
        "adult": True,
        "age": None,
        "emails": [],
        "phones": [],
        "social": {"facebook": "", "linkedin": "", "instagram": "", "nextdoor": ""},
        "employer": "",
        "search": search_urls(primary, city, address),
        "attempts": [],
    }


def seed_households() -> list[dict]:
    book = load_json(HOMEOWNERS_PATH, {"people": []})
    existing = {h.get("id"): h for h in (load_households_private().get("households") or [])}
    out = []
    for row in book.get("people") or []:
        hid = row.get("id")
        names = row.get("names") or []
        if not hid or not names:
            continue
        prev = existing.get(hid) or {}
        city = (row.get("city") or "").split("(")[0].strip() or "Dallas"
        address = row.get("address") or ""
        people = []
        for i, raw in enumerate(names):
            role = "homeowner" if i == 0 else "co_owner"
            card = person_card(raw, role, city, address)
            prior = next((p for p in (prev.get("people") or []) if p.get("name") == card["name"]), None)
            if prior:
                card["emails"] = list(prior.get("emails") or [])
                card["phones"] = list(prior.get("phones") or [])
                card["social"] = {**card["social"], **(prior.get("social") or {})}
                card["employer"] = prior.get("employer") or ""
                card["attempts"] = list(prior.get("attempts") or [])
                card["age"] = prior.get("age")
                if prior.get("adult") is False:
                    card["adult"] = False
            people.append(card)
        named = {p.get("name") for p in people}
        for prior in prev.get("people") or []:
            if prior.get("role") == "family" and prior.get("name") and prior.get("name") not in named:
                if prior.get("adult") is False:
                    continue
                people.append(prior)
                named.add(prior.get("name"))
        household = {
            "id": hid,
            "address": address,
            "city": city,
            "county": row.get("county") or "",
            "legal": row.get("legal") or "",
            "folder": folder_url(hid),
            "entity": "PMG Fund 1",
            "status": prev.get("status") or "NOT_REACHED",
            "people": people,
            "notes": list(prev.get("notes") or []),
            "finder": prev.get("finder") or {},
        }
        out.append(household)
    return out


def good_email(addr: str) -> bool:
    a = (addr or "").strip().lower()
    if "@" not in a or a.startswith("error"):
        return False
    return not any(s in a for s in SKIP_EMAIL)


def add_email(person: dict, addr: str, source: str) -> bool:
    addr = (addr or "").strip().lower()
    if not good_email(addr):
        return False
    if any(e.get("email") == addr for e in person.get("emails") or []):
        return False
    person.setdefault("emails", []).append({"email": addr, "source": source, "found_at": iso()})
    return True


def normalize_phone(raw: str) -> str:
    digits = re.sub(r"\D", "", raw or "")
    if len(digits) == 11 and digits.startswith("1"):
        digits = digits[1:]
    if len(digits) != 10:
        return ""
    return "+1" + digits


def add_phone(person: dict, raw: str, source: str, extra: dict | None = None) -> bool:
    phone = normalize_phone(raw)
    if not phone:
        return False
    existing = person.get("phones") or []
    for row in existing:
        prev = row.get("phone") if isinstance(row, dict) else str(row)
        if normalize_phone(prev) == phone:
            return False
    rec = {"phone": phone, "source": source, "found_at": iso()}
    extra = extra or {}
    for key in ("type", "carrier", "lastReported", "isPrimary"):
        val = extra.get(key)
        if val not in (None, ""):
            rec[key] = val
    person.setdefault("phones", []).append(rec)
    return True


def bing_hits(query: str) -> list[dict]:
    url = "https://www.bing.com/search?" + urllib.parse.urlencode({"q": query})
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html", "Accept-Language": "en-US"})
    try:
        with urllib.request.urlopen(req, timeout=18) as resp:
            raw = resp.read().decode("utf-8", "replace")
    except (OSError, urllib.error.URLError):
        return []
    items = []
    for m in re.finditer(r'<li class="b_algo"(.*?)</li>', raw, re.S):
        block = m.group(1)
        title_m = re.search(r"<h2[^>]*>(.*?)</h2>", block, re.S)
        href_m = re.search(r'<a[^>]+href="([^"]+)"', block)
        snip_m = re.search(r"<p[^>]*>(.*?)</p>", block, re.S)
        def strip(x):
            return re.sub(r"\s+", " ", re.sub("<[^>]+>", " ", x or "")).strip()
        items.append(
            {
                "title": strip(title_m.group(1) if title_m else ""),
                "url": href_m.group(1) if href_m else "",
                "snip": strip(snip_m.group(1) if snip_m else ""),
            }
        )
    for em in EMAIL_RE.findall(raw):
        items.append({"title": "", "url": "", "snip": em, "email": em.lower()})
    return items


def relevant(hit: dict, person: dict, household: dict) -> bool:
    blob = f"{hit.get('title','')} {hit.get('snip','')} {hit.get('url','')}".lower()
    ln = last_name(person["name"]).lower()
    if ln and ln not in blob:
        return False
    city = (household.get("city") or "").lower()
    num, street = street_bits(household.get("address") or "")
    if city and city.split()[0] in blob:
        return True
    if num and num in blob and street and street.lower() in blob:
        return True
    return False


def hunter_find(person: dict) -> list[str]:
    key = (os.environ.get("HUNTER_API_KEY") or "").strip()
    if not key:
        return []
    gate = budget.authorize(
        "hunter",
        "people_search_lookups",
        0.10,
        "Hunter.io email finder",
    )
    if not gate.get("ok"):
        return []
    bits = person["name"].split()
    if len(bits) < 2:
        return []
    url = "https://api.hunter.io/v2/email-finder?" + urllib.parse.urlencode(
        {
            "api_key": key,
            "first_name": bits[0],
            "last_name": bits[-1],
            "full_name": person["name"],
        }
    )
    try:
        raw = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=15).read()
        data = json.loads(raw.decode())
    except (OSError, urllib.error.URLError, json.JSONDecodeError):
        return []
    email = ((data.get("data") or {}).get("email")) or ""
    return [email] if email else []


def apply_visits(households: list[dict]) -> None:
    visits = load_visits()
    by_id = {}
    for ev in visits.get("events") or []:
        hid = ev.get("id")
        kind = ev.get("event") or "find_your_name"
        if not hid:
            continue
        incoming = "DELIVERED"
        if kind in {"download", "legal"}:
            incoming = "ENGAGED"
        if kind in {"complaint", "intake", "lawyer"}:
            incoming = "ACTIVE"
        by_id[hid] = bump_status(by_id.get(hid) or "NOT_REACHED", incoming)
    for h in households:
        if h["id"] in by_id:
            h["status"] = bump_status(h.get("status") or "NOT_REACHED", by_id[h["id"]])


def next_channel(household: dict) -> str:
    used = set()
    for p in household.get("people") or []:
        if p.get("adult") is False:
            continue
        for att in p.get("attempts") or []:
            used.add((p.get("role"), att.get("channel")))
        emails = p.get("emails") or []
        phones = p.get("phones") or []
        social = p.get("social") or {}
        role = p.get("role")
        if emails and (role, f"{role}_email" if role != "homeowner" else "homeowner_email") not in used:
            if role == "homeowner":
                return "homeowner_email"
            if role == "co_owner":
                return "co_owner_email"
            return "family_email"
        sms_ch = {"homeowner": "homeowner_sms", "co_owner": "co_owner_sms", "family": "family_sms"}.get(role)
        if phones and sms_ch and (role, sms_ch) not in used:
            return sms_ch
        for soc, ch in (("facebook", "facebook_dm"), ("linkedin", "linkedin_dm"), ("instagram", "instagram_dm"), ("nextdoor", "nextdoor_dm")):
            if social.get(soc) and (role, ch) not in used:
                return ch
        if p.get("employer") and (role, "employer") not in used:
            return "employer"
    if ("homeowner", "physical_mail") not in used:
        return "physical_mail"
    return "done"


def public_row(h: dict) -> dict:
    people = h.get("people") or []
    home = next((p for p in people if p.get("role") == "homeowner"), people[0] if people else {})
    co = [p for p in people if p.get("role") == "co_owner"]
    fam = [p for p in people if p.get("role") == "family"]
    direct = bool(home.get("emails"))
    secondary_named = bool(co)
    secondary_email = any(p.get("emails") for p in co + fam)
    social = any(any((p.get("social") or {}).values()) for p in people)
    nxt = next_channel(h)
    return {
        "id": h.get("id"),
        "name": home.get("name") or h.get("id"),
        "co_owners": [p.get("name") for p in co],
        "city": h.get("city") or "",
        "county": h.get("county") or "",
        "status": h.get("status") or "NOT_REACHED",
        "direct_email": direct,
        "secondary_named": secondary_named,
        "secondary_email": secondary_email,
        "social_profile": social,
        "needs_mail": (not direct) or nxt == "physical_mail",
        "next_channel": nxt,
        "folder": h.get("folder") or folder_url(h.get("id") or ""),
    }


def write_mail(household: dict) -> Path | None:
    hid = household.get("id") or "household"
    dest_dir = WAR_ROOM_COLONY / "mail"
    try:
        dest_dir.mkdir(parents=True, exist_ok=True)
    except OSError:
        return None
    dest = dest_dir / f"{hid}.html"
    home = next((p for p in household.get("people") or [] if p.get("role") == "homeowner"), {})
    names = " & ".join(p.get("name") for p in (household.get("people") or []) if p.get("role") in {"homeowner", "co_owner"})
    url = household.get("folder") or folder_url(hid)
    qr = "https://api.qrserver.com/v1/create-qr-code/?" + urllib.parse.urlencode({"size": "200x200", "data": url})
    addr = household.get("address") or ""
    body = (
        f"Public records show a potential title defect connected to your property at {addr}. "
        f"Recorded instruments involving PMG Fund 1 may affect your title. You can review and download "
        "the documents at factsmatterproject.org — search your name or street address. This is an automated "
        "notification from Facts Matter, operated by B&N Digital Holdings Trust."
    )
    dest.write_text(
        f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Facts Matter — {home.get('name') or hid}</title>
<style>
@page {{ size: letter; margin: 0.85in; }}
body {{ font: 16px/1.5 "Helvetica Neue", Helvetica, Arial, sans-serif; color: #121212; }}
h1 {{ font-family: Georgia, serif; font-weight: 400; font-size: 1.6rem; letter-spacing: 0.08em; text-transform: uppercase; }}
.qr {{ float: right; margin: 0 0 1rem 1rem; }}
.addr {{ white-space: pre-line; margin: 0 0 1.4rem; }}
.foot {{ margin-top: 2rem; font-size: 0.85rem; color: #555; }}
</style>
</head>
<body>
<p>Facts Matter / B&amp;N Digital Holdings Trust</p>
<h1>Public records notice</h1>
<img class="qr" src="{qr}" alt="QR code to household folder" width="160" height="160">
<p class="addr">{names}<br>{addr}</p>
<p>{body}</p>
<p>Working archive (same folder):<br><a href="{url}">{url}</a></p>
<p class="foot">One notice. If you want no further mail, write UNSUBSCRIBE to factsmatter.tips@gmail.com.<br>
Facts Matter / B&amp;N Digital Holdings Trust · 10018 Church Road · Dallas, TX 75238</p>
</body>
</html>
"""
    )
    household["mail_path"] = str(dest)
    return dest


def write_operator_pack(households: list[dict], summary: dict) -> Path | None:
    try:
        WAR_ROOM_COLONY.mkdir(parents=True, exist_ok=True)
    except OSError:
        return None
    dest = WAR_ROOM_COLONY / "contact-finder.html"
    blocks = []
    for h in households:
        people_html = []
        for p in h.get("people") or []:
            emails = ", ".join(e.get("email") for e in (p.get("emails") or [])) or "none found"
            search = p.get("search") or {}
            links = " · ".join(f'<a href="{u}">{k}</a>' for k, u in search.items() if u)
            people_html.append(
                f"<li><strong>{p.get('name')}</strong> ({p.get('role')}) — emails: {emails}<br>{links}</li>"
            )
        blocks.append(
            f"<article><h2>{h.get('id')}</h2><p>{h.get('address')} · status {h.get('status')} · next {next_channel(h)}</p>"
            f"<ul>{''.join(people_html)}</ul></article>"
        )
    dest.write_text(
        "<!DOCTYPE html><html><head><meta charset='utf-8'><title>Contact Finder pack</title>"
        "<style>body{font:15px/1.45 Helvetica,sans-serif;margin:2rem;max-width:50rem}"
        "article{border-top:1px solid #ddd;padding:1rem 0} a{color:#111}</style></head><body>"
        "<p><strong>PRIVATE.</strong> Open people-search links in a regular browser (they captcha bots).</p>"
        f"<p>Direct emails {summary.get('direct_email')} · co-owners on deed {summary.get('secondary_named')} · "
        f"need physical mail {summary.get('needs_mail')}</p>"
        + "".join(blocks)
        + "</body></html>"
    )
    return dest


def live_search(households: list[dict]) -> dict:
    notes = {
        "truepeoplesearch": "skipped — captcha wall",
        "fastpeoplesearch": "skipped — 403",
        "thatsthem": "skipped — 403",
        "whitepages": "skipped — no API",
        "facebook": "search URLs only until a page token exists",
        "linkedin": "search URLs only until an app token exists",
        "instagram": "search URLs only",
        "nextdoor": "no public API",
        "voter": "skipped — Texas lookup requires DOB/SSN",
        "county_tax": "owner name is already on the deed card; CAD portals do not publish email",
    }
    found = 0
    if (os.environ.get("HUNTER_API_KEY") or "").strip():
        notes["hunter"] = "keyed"
    else:
        notes["hunter"] = "skipped — set HUNTER_API_KEY"
    from skip_trace import enrich_households

    traced = enrich_households(households)
    notes.update(traced.get("notes") or {})
    found += int(traced.get("emails_found") or 0)
    if not (os.environ.get("PDL_API_KEY") or "").strip() and "pdl" not in notes:
        notes["pdl"] = "skipped — set PDL_API_KEY"
    actions = os.environ.get("GITHUB_ACTIONS") == "true"
    force_bing = os.environ.get("COLONY_FORCE_BING") == "1"
    do_bing = os.environ.get("COLONY_SKIP_BING") != "1" and (force_bing or not actions)
    if not do_bing:
        notes["bing"] = "skipped on Actions / COLONY_SKIP_BING — operator pack has search URLs"
    else:
        notes["bing"] = "live, last-name + city/street filter"
    for h in households:
        skip_bing = not do_bing
        last_bing = (h.get("finder") or {}).get("bing_at")
        if do_bing and last_bing and os.environ.get("COLONY_FORCE_BING") != "1":
            try:
                at = datetime.fromisoformat(str(last_bing).replace("Z", "+00:00"))
                skip_bing = now() - at < timedelta(hours=12)
            except ValueError:
                skip_bing = False
        for p in h.get("people") or []:
            if p.get("adult") is False:
                continue
            for em in hunter_find(p):
                if add_email(p, em, "hunter"):
                    found += 1
            if skip_bing:
                continue
            q = f"\"{p['name']}\" {h.get('city') or ''} email"
            hits = bing_hits(q)
            time.sleep(0.35)
            for hit in hits:
                blob = f"{hit.get('title','')} {hit.get('snip','')} {hit.get('email','')}"
                if hit.get("email") and relevant({"title": blob, "snip": blob, "url": hit.get("url")}, p, h):
                    if add_email(p, hit["email"], "bing"):
                        found += 1
                if not relevant(hit, p, h):
                    continue
                url = hit.get("url") or ""
                if "linkedin.com/in/" in url and not (p.get("social") or {}).get("linkedin"):
                    p.setdefault("social", {})["linkedin"] = url.split("?")[0]
                if "facebook.com/" in url and "/search" not in url and not (p.get("social") or {}).get("facebook"):
                    p.setdefault("social", {})["facebook"] = url.split("?")[0]
            h.setdefault("finder", {})["bing_at"] = iso()
    return {"emails_found": found, "notes": notes}


def summarize(households: list[dict]) -> dict:
    rows = [public_row(h) for h in households]
    counts = {s: 0 for s in ("NOT_REACHED", "CONTACTED", "DELIVERED", "ENGAGED", "ACTIVE")}
    for r in rows:
        counts[r["status"]] = counts.get(r["status"], 0) + 1
    return {
        "total": len(rows),
        "direct_email": sum(1 for r in rows if r["direct_email"]),
        "secondary_named": sum(1 for r in rows if r["secondary_named"]),
        "secondary_email": sum(1 for r in rows if r["secondary_email"]),
        "social_profile": sum(1 for r in rows if r["social_profile"]),
        "needs_mail": sum(1 for r in rows if r["needs_mail"]),
        "status": counts,
        "mail_ids": [r["id"] for r in rows if r["needs_mail"]],
        "direct_ids": [r["id"] for r in rows if r["direct_email"]],
        "secondary_ids": [r["id"] for r in rows if r["secondary_named"] and not r["direct_email"]],
    }


def push_contactable_leads(households: list[dict]) -> None:
    from common import merge_leads, save_private_leads

    existing = load_private_leads()
    fresh = []
    for h in households:
        for p in h.get("people") or []:
            if p.get("adult") is False:
                continue
            emails = p.get("emails") or []
            phones = p.get("phones") or []
            phone0 = ""
            if phones:
                row = phones[0]
                phone0 = row.get("phone") if isinstance(row, dict) else str(row or "")
            role = p.get("role") or "homeowner"
            if emails:
                for em in emails:
                    fresh.append(
                        {
                            "id": f"hh-{h['id']}-{role}-{em['email']}",
                            "kind": "contactable",
                            "outreach": True,
                            "adult": True,
                            "source": "contact_finder",
                            "household_id": h["id"],
                            "role": role,
                            "name": p.get("name"),
                            "location": h.get("city"),
                            "address": h.get("address"),
                            "email": em["email"],
                            "phone": phone0,
                            "url": h.get("folder"),
                            "said": "Named on the recorded deed of trust / assignment.",
                            "entity": "PMG Fund 1",
                            "pattern": "self-dealing assignment",
                            "status": "queued",
                            "found_at": em.get("found_at") or iso(),
                        }
                    )
            elif phone0:
                fresh.append(
                    {
                        "id": f"hh-{h['id']}-{role}-sms",
                        "kind": "contactable",
                        "outreach": True,
                        "adult": True,
                        "source": "contact_finder",
                        "household_id": h["id"],
                        "role": role,
                        "name": p.get("name"),
                        "location": h.get("city"),
                        "address": h.get("address"),
                        "email": "",
                        "phone": phone0,
                        "url": h.get("folder"),
                        "said": "Named on the recorded deed of trust / assignment.",
                        "entity": "PMG Fund 1",
                        "pattern": "self-dealing assignment",
                        "status": "queued",
                        "found_at": iso(),
                    }
                )
    save_private_leads(merge_leads(existing, fresh))


def main() -> int:
    load_colony_env()
    households = seed_households()
    search = live_search(households)
    apply_visits(households)
    for h in households:
        write_mail(h)
        h["next_channel"] = next_channel(h)
        h["finder"] = {**(h.get("finder") or {}), **(search.get("notes") or {}), "emails_live": search.get("emails_found")}
    summary = summarize(households)
    save_households_private({"households": households, "summary": summary})
    public_rows = [public_row(h) for h in households]
    save_json(
        PUBLIC_HOUSEHOLDS_PATH,
        {"updated": iso(), "summary": summary, "households": public_rows},
    )
    public = load_public()
    public["households"] = summary
    public["updated"] = iso()
    save_json(PUBLIC_PATH, public)
    push_contactable_leads(households)
    pack = write_operator_pack(households, summary)
    write_admin_desk(public, load_private_leads(), None)
    print(
        "finder households={total} direct_email={direct_email} "
        "co_owners_on_deed={secondary_named} secondary_email={secondary_email} "
        "needs_mail={needs_mail} pack={pack}".format(pack=pack or "-", **summary)
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
