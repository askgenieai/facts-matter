#!/usr/bin/env python3
"""Skip-trace the 35 Find Your Name households.

People Data Labs Person Enrichment first (free tier, contact fields obfuscated).
Apify memo23/property-skip-tracing only if usable emails/phones are still 0,
capped at $4 through budget.authorize.

Never invents an email or phone. Last-name match before attaching a hit.
Writes private-households.json only. Public overlay stays counts.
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
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import budget
from common import (
    PUBLIC_HOUSEHOLDS_PATH,
    PUBLIC_PATH,
    UA,
    WAR_ROOM_COLONY,
    iso,
    load_colony_env,
    load_households_private,
    load_public,
    save_households_private,
    save_json,
)
from find_contacts import (
    add_email,
    last_name,
    person_card,
    public_row,
    push_contactable_leads,
    summarize,
    write_operator_pack,
)

PDL_BULK = "https://api.peopledatalabs.com/v5/person/bulk"
APIFY_ACTOR = "memo23~property-skip-tracing"
APIFY_MAX_USD = 4.0
MIN_LIKELIHOOD = 6
TX_ZIP = re.compile(r"\b(\d{5})(?:-\d{4})?\b")


def _post(url: str, payload, headers: dict, timeout: int = 60) -> tuple[int, dict | list | str]:
    data = json.dumps(payload).encode()
    req = urllib.request.Request(url, data=data, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", "replace")
            try:
                return resp.status, json.loads(raw)
            except json.JSONDecodeError:
                return resp.status, raw
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8", "replace")
        try:
            body = json.loads(raw)
        except json.JSONDecodeError:
            body = raw
        return exc.code, body


def _get(url: str, headers: dict | None = None, timeout: int = 45):
    req = urllib.request.Request(url, headers=headers or {"User-Agent": UA, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8", "replace"))


def street_line(address: str) -> str:
    text = (address or "").strip()
    if "," in text:
        return text.split(",", 1)[0].strip()
    return text


def zip_of(address: str) -> str:
    m = TX_ZIP.search(address or "")
    return m.group(1) if m else ""


def last_name_matches(a: str, b: str) -> bool:
    la = last_name(a or "").lower()
    lb = last_name(b or "").lower()
    return bool(la and lb and la == lb)


def as_list(value) -> list:
    if value is None:
        return []
    if isinstance(value, list):
        return value
    if isinstance(value, str):
        return [p.strip() for p in re.split(r"[;,]", value) if p.strip()]
    return [value]


def usable_email(value) -> str:
    if isinstance(value, str) and "@" in value and "true" not in value.lower() and "false" not in value.lower():
        addr = value.strip().lower()
        if any(ch in addr for ch in "*•") or "..." in addr:
            return ""
        return addr
    if isinstance(value, dict):
        return usable_email(value.get("address") or value.get("email") or "")
    return ""


def usable_phone(value) -> str:
    from find_contacts import normalize_phone

    if isinstance(value, dict):
        return normalize_phone(str(value.get("number") or value.get("phone") or value.get("raw") or ""))
    if isinstance(value, (int, float)):
        return ""
    if isinstance(value, bool):
        return ""
    return normalize_phone(str(value or ""))


def pdl_flag(value) -> bool | None:
    if value is True:
        return True
    if value is False:
        return False
    if isinstance(value, list) and value:
        return True
    if isinstance(value, str) and value.strip():
        return True
    return None


def pdl_requests(households: list[dict]) -> list[dict]:
    reqs = []
    index = []
    for h in households:
        locality = (h.get("city") or "").split("(")[0].strip() or "Dallas"
        street = street_line(h.get("address") or "")
        postal = zip_of(h.get("address") or "")
        for i, person in enumerate(h.get("people") or []):
            if person.get("adult") is False:
                continue
            name = (person.get("name") or "").strip()
            if not name:
                continue
            params = {
                "name": name,
                "locality": locality,
                "region": "Texas",
                "country": "United States",
            }
            if street:
                params["street_address"] = street
            if postal:
                params["postal_code"] = postal
            reqs.append({"params": params, "min_likelihood": MIN_LIKELIHOOD})
            index.append((h, i, person))
    return reqs, index


def apply_pdl_record(person: dict, record: dict) -> dict:
    stats = {"matched": False, "email": 0, "phone": 0, "obfuscated_email": False, "obfuscated_phone": False}
    if not isinstance(record, dict):
        return stats
    status = record.get("status")
    data = record.get("data") if status in (None, 200) else None
    if not data and record.get("id"):
        data = record
    if not data:
        person.setdefault("pdl", {})["matched"] = False
        person["pdl"]["at"] = iso()
        person["pdl"]["status"] = status or record.get("error") or "empty"
        return stats
    stats["matched"] = True
    likelihood = record.get("likelihood") or data.get("likelihood")
    job = data.get("job_title") or ""
    employer = data.get("job_company_name") or data.get("job_company_website") or ""
    linkedin = data.get("linkedin_url") or ""
    emails = as_list(data.get("emails") or data.get("work_email") or data.get("personal_emails"))
    phones = as_list(data.get("phone_numbers") or data.get("mobile_phone") or data.get("phone_number"))
    has_email = pdl_flag(data.get("emails") if not emails else emails)
    has_phone = pdl_flag(data.get("phone_numbers") if not phones else phones)
    usable_e = 0
    usable_p = 0
    obfuscated_e = False
    obfuscated_p = False
    for item in emails:
        addr = usable_email(item)
        if addr:
            from find_contacts import add_email as _add

            if _add(person, addr, "pdl"):
                usable_e += 1
        elif item is True or (isinstance(item, dict) and item.get("address") is True):
            obfuscated_e = True
    if not emails and data.get("emails") is True:
        obfuscated_e = True
    from find_contacts import add_phone as _add_phone

    for item in phones:
        phone = usable_phone(item)
        if phone:
            if _add_phone(person, phone, "pdl"):
                usable_p += 1
        elif item is True or (isinstance(item, dict) and item.get("number") is True):
            obfuscated_p = True
    if not phones and data.get("phone_numbers") is True:
        obfuscated_p = True
    if isinstance(linkedin, str) and "linkedin.com" in linkedin:
        person.setdefault("social", {})["linkedin"] = linkedin.split("?")[0]
    if employer and not person.get("employer"):
        person["employer"] = str(employer)
    person["pdl"] = {
        "matched": True,
        "likelihood": likelihood,
        "job_title": job or None,
        "employer": employer or None,
        "has_email": True if (usable_e or obfuscated_e or has_email) else False,
        "has_phone": True if (usable_p or obfuscated_p or has_phone) else False,
        "contact_obfuscated": bool(obfuscated_e or obfuscated_p),
        "at": iso(),
    }
    stats["email"] = usable_e
    stats["phone"] = usable_p
    stats["obfuscated_email"] = obfuscated_e
    stats["obfuscated_phone"] = obfuscated_p
    return stats


def enrich_pdl(households: list[dict]) -> dict:
    key = (os.environ.get("PDL_API_KEY") or "").strip()
    notes = {"pdl": "skipped — set PDL_API_KEY"}
    force = os.environ.get("COLONY_FORCE_SKIP_TRACE") == "1"
    already = sum(1 for h in households for p in (h.get("people") or []) if (p.get("pdl") or {}).get("at"))
    if already and not force:
        notes["pdl"] = f"already enriched ({already} people) — set COLONY_FORCE_SKIP_TRACE=1 to rerun"
        return {"notes": notes, "attempted": 0, "matched": already, "usable_emails": 0, "usable_phones": 0, "obfuscated": 0, "http": None}
    stats = {
        "attempted": 0,
        "matched": 0,
        "usable_emails": 0,
        "usable_phones": 0,
        "obfuscated": 0,
        "http": None,
    }
    if not key:
        return {"notes": notes, **stats}
    gate = budget.authorize("hunter", "people_search_lookups", 0, "PDL Person Enrichment bulk (free tier)")
    if not gate.get("ok"):
        notes["pdl"] = f"blocked — {gate.get('reason')}"
        return {"notes": notes, **stats}
    reqs, index = pdl_requests(households)
    stats["attempted"] = len(reqs)
    emails = 0
    phones = 0
    matched = 0
    obfuscated = 0
    headers = {
        "X-Api-Key": key,
        "Content-Type": "application/json",
        "User-Agent": UA,
        "Accept": "application/json",
    }
    # Free plan: 100 records / month. Chunk 80 to leave headroom.
    chunks = [list(zip(reqs[i : i + 80], index[i : i + 80])) for i in range(0, len(reqs), 80)]
    http = None
    for chunk in chunks:
        body = [item[0] for item in chunk]
        people = [item[1] for item in chunk]
        http, payload = _post(PDL_BULK, body, headers, timeout=90)
        if http >= 400:
            notes["pdl"] = f"http {http}"
            stats["http"] = http
            break
        rows = payload if isinstance(payload, list) else []
        for rec, (_h, _i, person) in zip(rows, people):
            result = apply_pdl_record(person, rec if isinstance(rec, dict) else {})
            if result["matched"]:
                matched += 1
            emails += result["email"]
            phones += result["phone"]
            if result["obfuscated_email"] or result["obfuscated_phone"]:
                obfuscated += 1
        time.sleep(0.4)
    stats.update(
        {
            "matched": matched,
            "usable_emails": emails,
            "usable_phones": phones,
            "obfuscated": obfuscated,
            "http": http,
        }
    )
    if obfuscated and emails == 0:
        notes["pdl"] = (
            f"keyed — {matched}/{stats['attempted']} matched, "
            f"contact fields obfuscated on free tier ({obfuscated} flags, 0 usable emails)"
        )
    else:
        notes["pdl"] = f"keyed — {matched}/{stats['attempted']} matched, {emails} usable emails, {phones} phones"
    return {"notes": notes, **stats}


def household_address_line(h: dict) -> str:
    addr = (h.get("address") or "").strip()
    if "TX" in addr.upper() or TX_ZIP.search(addr):
        if ", TX" in addr.upper() or " Texas" in addr:
            return addr
        # "4021 Cedar Creek Dr, Garland 75043-1912"
        return re.sub(r",\s*([A-Za-z .]+)\s+(\d{5}(?:-\d{4})?)\s*$", r", \1, TX \2", addr)
    city = (h.get("city") or "Dallas").split("(")[0].strip()
    return f"{addr}, {city}, TX"


def address_key(text: str) -> str:
    digits = re.findall(r"\d+", text or "")
    street = re.sub(r"[^a-z0-9]+", " ", (text or "").lower())
    bits = street.split()
    num = digits[0] if digits else ""
    name = ""
    for w in bits:
        if w.isdigit() or w in {"tx", "texas", "dr", "drive", "st", "street", "ln", "lane", "ave", "ct", "rd", "road"}:
            continue
        if len(w) > 2:
            name = w
            break
    return f"{num}|{name}"


def apply_apify_row(households: list[dict], row: dict) -> dict:
    from find_contacts import add_phone

    stats = {"email": 0, "phone": 0, "attached": False, "skipped": ""}
    found_names = []
    for key_name in ("name", "ownerFullName", "countyOwnerName"):
        v = str(row.get(key_name) or "").strip()
        if v and v not in found_names:
            found_names.append(v)
    for rel in as_list(row.get("relatives") or row.get("relatedTo")):
        if isinstance(rel, dict):
            v = str(rel.get("name") or rel.get("fullName") or "").strip()
        else:
            v = str(rel or "").strip()
        if v and v not in found_names:
            found_names.append(v)
    found_name = found_names[0] if found_names else ""
    prop = str(row.get("propertyAddress") or row.get("inputStreet") or "") + " " + str(row.get("inputCityStateZip") or "")
    key = address_key(prop) or address_key(str(row.get("inputStreet") or ""))
    house = None
    if key:
        for h in households:
            if address_key(h.get("address") or "") == key:
                house = h
                break
    if house is None:
        stats["skipped"] = "no_address_match"
        return stats
    emails = as_list(row.get("emailAddresses") or row.get("emails"))
    phones = as_list(row.get("phoneNumbers") or row.get("phones"))
    phones.extend(as_list(row.get("phoneDetails")))
    age = row.get("age")
    try:
        age_n = int(age) if age not in (None, "") else None
    except (TypeError, ValueError):
        age_n = None
    if age_n is not None and age_n < 18:
        stats["skipped"] = "under_18"
        return stats
    target = None
    for candidate in found_names:
        for p in house.get("people") or []:
            if p.get("adult") is False:
                continue
            if last_name_matches(p.get("name") or "", candidate):
                target = p
                found_name = candidate
                break
        if target:
            break
    if target is None and found_names:
        home = next((p for p in (house.get("people") or []) if p.get("role") == "homeowner"), None)
        family_name = next((n for n in found_names if home and last_name_matches(home.get("name") or "", n)), "")
        if home and family_name:
            card = person_card(family_name, "family", house.get("city") or "", house.get("address") or "")
            if age_n is not None:
                card["age"] = age_n
            house.setdefault("people", []).append(card)
            target = card
        else:
            stats["skipped"] = "last_name_mismatch"
            return stats
    if target is None:
        stats["skipped"] = "last_name_mismatch" if found_names else "no_person"
        return stats
    for item in emails:
        addr = usable_email(item)
        if addr and add_email(target, addr, "apify"):
            stats["email"] += 1
    for item in phones:
        phone = usable_phone(item)
        if phone and add_phone(target, phone, "apify"):
            stats["phone"] += 1
    lives = row.get("livesIn") or ""
    if lives:
        house.setdefault("notes", []).append(f"apify livesIn={lives}")
    stats["attached"] = True
    return stats


def enrich_apify(households: list[dict]) -> dict:
    token = (os.environ.get("APIFY_TOKEN") or "").strip()
    notes = {"apify": "skipped — set APIFY_TOKEN"}
    stats = {"ran": False, "usable_emails": 0, "usable_phones": 0, "rows": 0, "reason": ""}
    if not token:
        return {"notes": notes, **stats}
    gate = budget.authorize(
        "hunter",
        "people_search_lookups",
        APIFY_MAX_USD,
        "Apify memo23 property skip-trace (cap $4)",
    )
    if not gate.get("ok"):
        notes["apify"] = f"blocked — {gate.get('reason')}"
        stats["reason"] = gate.get("reason") or "blocked"
        return {"notes": notes, **stats}
    addresses = [household_address_line(h) for h in households if h.get("address")]
    payload = {"addresses": addresses, "maxItems": 120}
    url = f"https://api.apify.com/v2/acts/{APIFY_ACTOR}/runs?token={urllib.parse.quote(token)}"
    http, body = _post(url, payload, {"Content-Type": "application/json", "Accept": "application/json", "User-Agent": UA}, timeout=60)
    if http >= 400 or not isinstance(body, dict):
        notes["apify"] = f"http {http}"
        stats["reason"] = f"http {http}"
        return {"notes": notes, **stats}
    run = (body.get("data") or {}) if isinstance(body, dict) else {}
    run_id = run.get("id")
    if not run_id:
        notes["apify"] = "no run id"
        stats["reason"] = "no run id"
        return {"notes": notes, **stats}
    status = run.get("status") or "RUNNING"
    dataset = run.get("defaultDatasetId")
    deadline = time.time() + 420
    while status in {"READY", "RUNNING"} and time.time() < deadline:
        time.sleep(6)
        info = _get(
            f"https://api.apify.com/v2/actor-runs/{run_id}?token={urllib.parse.quote(token)}",
            {"Accept": "application/json", "User-Agent": UA},
        )
        run = info.get("data") or {}
        status = run.get("status") or status
        dataset = run.get("defaultDatasetId") or dataset
    if status != "SUCCEEDED":
        notes["apify"] = f"run {status}"
        stats["reason"] = status
        return {"notes": notes, **stats}
    items = _get(
        f"https://api.apify.com/v2/datasets/{dataset}/items?token={urllib.parse.quote(token)}",
        {"Accept": "application/json", "User-Agent": UA},
    )
    if not isinstance(items, list):
        items = []
    emails = phones = 0
    for row in items:
        if not isinstance(row, dict):
            continue
        result = apply_apify_row(households, row)
        emails += result["email"]
        phones += result["phone"]
    notes["apify"] = f"ran — {len(items)} rows, {emails} emails, {phones} phones (last-name match)"
    stats.update({"ran": True, "usable_emails": emails, "usable_phones": phones, "rows": len(items), "reason": "ok"})
    return {"notes": notes, **stats}


def enrich_households(households: list[dict]) -> dict:
    pdl = enrich_pdl(households)
    usable = 0
    for h in households:
        for p in h.get("people") or []:
            usable += len(p.get("emails") or [])
            usable += len(p.get("phones") or [])
    apify = {"notes": {"apify": "not needed — contacts already on file"}, "ran": False, "usable_emails": 0, "usable_phones": 0, "rows": 0, "reason": "skipped"}
    already_apify = any(str((h.get("finder") or {}).get("apify") or "").startswith("ran") for h in households)
    if usable == 0 and already_apify and os.environ.get("COLONY_FORCE_SKIP_TRACE") != "1":
        apify = {
            "notes": {"apify": "already ran — set COLONY_FORCE_SKIP_TRACE=1 to rerun"},
            "ran": False,
            "usable_emails": 0,
            "usable_phones": 0,
            "rows": 0,
            "reason": "already",
        }
    elif usable == 0:
        apify = enrich_apify(households)
    notes = {**(pdl.get("notes") or {}), **(apify.get("notes") or {})}
    emails_found = 0
    for h in households:
        h.setdefault("finder", {}).update(notes)
        for p in h.get("people") or []:
            emails_found += len([e for e in (p.get("emails") or []) if e.get("source") in {"pdl", "apify"}])
    return {
        "emails_found": emails_found,
        "notes": notes,
        "pdl": {k: v for k, v in pdl.items() if k != "notes"},
        "apify": {k: v for k, v in apify.items() if k != "notes"},
    }


def write_log(result: dict, summary: dict) -> None:
    path = WAR_ROOM_COLONY / "skip-trace-log.json"
    row = {
        "at": iso(),
        "households": summary.get("total"),
        "direct_email": summary.get("direct_email"),
        "secondary_email": summary.get("secondary_email"),
        "pdl": result.get("pdl"),
        "apify": result.get("apify"),
        "notes": result.get("notes"),
    }
    save_json(path, row)


def main() -> int:
    load_colony_env()
    data = load_households_private()
    households = data.get("households") or []
    if not households:
        print("skip_trace: no private households", file=sys.stderr)
        return 1
    result = enrich_households(households)
    summary = summarize(households)
    save_households_private({"households": households, "summary": summary})
    save_json(
        PUBLIC_HOUSEHOLDS_PATH,
        {"updated": iso(), "summary": summary, "households": [public_row(h) for h in households]},
    )
    public = load_public()
    public["households"] = summary
    public["skip_trace"] = {
        "updated": iso(),
        "pdl_attempted": (result.get("pdl") or {}).get("attempted") or 0,
        "pdl_matched": (result.get("pdl") or {}).get("matched") or 0,
        "pdl_usable_emails": (result.get("pdl") or {}).get("usable_emails") or 0,
        "apify_ran": bool((result.get("apify") or {}).get("ran")),
        "direct_email": summary.get("direct_email") or 0,
    }
    public["updated"] = iso()
    save_json(PUBLIC_PATH, public)
    write_log(result, summary)
    write_operator_pack(households, summary)
    push_contactable_leads(households)
    print(
        "skip_trace households={total} direct_email={direct_email} "
        "pdl_matched={matched} apify={apify}".format(
            matched=(result.get("pdl") or {}).get("matched"),
            apify=(result.get("apify") or {}).get("reason") or (result.get("notes") or {}).get("apify"),
            **summary,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
