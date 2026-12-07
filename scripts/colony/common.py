#!/usr/bin/env python3
"""Shared Colony paths, entities, and public-count helpers.

Private lead names, emails, and household URLs never go in public.json.
"""
from __future__ import annotations

import hashlib
import json
import os
import sys
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
COLONY = ROOT / "content" / "colony"
PUBLIC_PATH = COLONY / "public.json"
SEEN_PATH = COLONY / "seen.json"
AGENTS_PATH = COLONY / "agents.json"
WALL_PATH = ROOT / "content" / "wall.json"
HOMEOWNERS_PATH = ROOT / "content" / "homeowners.json"
CHALLENGE_LOG = ROOT / "content" / "challenges" / "log.json"
INTEL_FEED = ROOT / "content" / "intelligence" / "feed.json"
HUNT_STATE_PATH = COLONY / "hunt-state.json"
HUNT_TARGETS_PATH = COLONY / "hunt-targets.json"

WAR_ROOM_COLONY = Path.home() / "WAR_ROOM" / "FACTS_MATTER_SECURITY" / "colony"

CANONICAL = "https://factsmatterproject.org/"
UA = "FactsMatterColony/1.0 (+https://factsmatterproject.org/; public-records research)"

TEMPLATE = (
    "Public records show a potential title defect connected to your property at [address]. "
    "Recorded instruments involving [entity] may affect your title. You can review and download "
    "the documents at factsmatterproject.org — search your name or street address. This is an automated "
    "notification from Facts Matter, operated by B&N Digital Holdings Trust."
)

TEMPLATE_SECONDARY = (
    "We found public records that may affect the title on the property at [address]. "
    "This may concern someone in your household. They can review the documents at factsmatterproject.org "
    "by searching the address. This is an automated notification from Facts Matter, a public records "
    "platform operated by B&N Digital Holdings Trust."
)

HOUSEHOLD_STATUSES = ("NOT_REACHED", "CONTACTED", "DELIVERED", "ENGAGED", "ACTIVE")
STATUS_RANK = {s: i for i, s in enumerate(HOUSEHOLD_STATUSES)}
PUBLIC_HOUSEHOLDS_PATH = COLONY / "households-public.json"

ENTITIES = [
    "CarolCorp",
    "CarolCorp Inc",
    "PMG LLC",
    "Private Mortgage Group",
    "PMG Fund 1",
    "PMG Fund I",
    "August REI",
    "SN Servicing",
    "FBLIC",
    "Family Benefit Life Insurance Company",
    "HOInvest400",
    "ICM",
    "HSTX",
    "Carol Ussery",
    "Shellpoint",
    "NewRez",
    "Rithm Capital",
]

ENTITY_NEEDLES = (
    "carolcorp",
    "carol ussery",
    "pmg fund",
    "pmg llc",
    "private mortgage group",
    "august rei",
    "sn servicing",
    "fblic",
    "family benefit life",
    "hoinvest400",
    "hstx",
    "shellpoint",
    "newrez",
    "rithm capital",
)

RULE_408 = (
    "master_letter",
    "master letter",
    "demand_letter",
    "demand letter",
    "settlement_terms",
    "settlement terms",
    "what_happens_next",
    "what happens next",
    "what_this_costs_you",
    "what this costs you",
    "letter_to_all",
    "letter to all",
)

SCREENSHOT_EXT = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".heic", ".bmp", ".tif", ".tiff"}

DFW_WORDS = (
    "dallas",
    "dfw",
    "collin",
    "denton",
    "tarrant",
    "rockwall",
    "frisco",
    "plano",
    "mckinney",
    "irving",
    "garland",
    "mesquite",
    "arlington",
    "fort worth",
    "texas",
)

POSTAL = (
    "B&N Digital Holdings Trust\n"
    "Dallas, TX 75238"
)


def iso(dt: datetime | None = None) -> str:
    return (dt or datetime.now(timezone.utc)).astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def load_colony_env() -> None:
    """Load WAR_ROOM colony .env into os.environ.

    Loads FACTS_MATTER_COLONY_SEND when the private .env has it.
    Does not overwrite keys already in the process environment.
    """
    paths = (
        WAR_ROOM_COLONY / ".env",
        Path.home() / "WAR_ROOM" / "FACTS_MATTER_SECURITY" / ".env",
    )
    for path in paths:
        if not path.is_file():
            continue
        try:
            raw = path.read_text()
        except OSError:
            continue
        for line in raw.splitlines():
            s = line.strip()
            if not s or s.startswith("#") or "=" not in s:
                continue
            key, _, val = s.partition("=")
            key = key.strip()
            val = val.strip().strip("'").strip('"')
            if not key:
                continue
            if key not in os.environ:
                os.environ[key] = val


def set_colony_env(key: str, value: str) -> None:
    """Write one key into the private colony .env."""
    path = WAR_ROOM_COLONY / ".env"
    path.parent.mkdir(parents=True, exist_ok=True)
    lines = path.read_text().splitlines() if path.exists() else []
    found = False
    out = []
    prefix = f"{key}="
    for line in lines:
        if line.startswith(prefix) or line.startswith(f"{key} ="):
            out.append(f"{key}={value}")
            found = True
        else:
            out.append(line)
    if not found:
        if out and out[-1].strip():
            out.append("")
        out.append(f"{key}={value}")
    path.write_text("\n".join(out) + "\n")
    os.chmod(path, 0o600)
    os.environ[key] = value


def ensure_hunter_python() -> None:
    """Re-exec under .venv-py312 so Crawl4AI (Python 3.10–3.13) can load."""
    if os.environ.get("FACTS_MATTER_HUNTER_BOOTSTRAPPED") == "1":
        return
    try:
        import crawl4ai  # noqa: F401
        return
    except ImportError:
        pass
    venv = ROOT / ".venv-py312" / "bin" / "python"
    if venv.exists() and Path(sys.executable).resolve() != venv.resolve():
        os.environ["FACTS_MATTER_HUNTER_BOOTSTRAPPED"] = "1"
        os.execv(str(venv), [str(venv), *sys.argv])


def now() -> datetime:
    return datetime.now(timezone.utc)


def load_json(path: Path, fallback):
    if not path.exists():
        return fallback
    try:
        return json.loads(path.read_text())
    except (OSError, json.JSONDecodeError):
        return fallback


def save_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2) + "\n")


def fetch(url: str, timeout: int = 25, headers: dict | None = None) -> bytes:
    hdrs = {"User-Agent": UA, "Accept": "application/json, text/html;q=0.8, */*;q=0.5"}
    if headers:
        hdrs.update(headers)
    req = urllib.request.Request(url, headers=hdrs)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def key_for(*parts: str) -> str:
    raw = "|".join(parts)
    return hashlib.sha256(raw.encode("utf-8", "replace")).hexdigest()[:16]


def fill_template(address: str, entity: str, template: str | None = None) -> str:
    text = template or TEMPLATE
    return text.replace("[address]", address or "the recorded property").replace(
        "[entity]", entity or "a named entity on the chain"
    )


def entity_in(text: str) -> str:
    t = (text or "").lower()
    for name in ENTITIES:
        if name.lower() in t:
            return name
    return ""


def looks_dfw(text: str) -> bool:
    t = (text or "").lower()
    return any(w in t for w in DFW_WORDS)


def is_rule_408(text: str) -> bool:
    t = (text or "").lower().replace("-", " ").replace("_", " ")
    return any(n.replace("_", " ") in t for n in RULE_408)


def wall_counts() -> tuple[int, int, int]:
    wall = load_json(WALL_PATH, {"groups": []})
    docs = sum(len(g.get("items") or []) for g in (wall.get("groups") or []))
    people = load_json(HOMEOWNERS_PATH, {"people": []})
    rows = people.get("people") or []
    addrs = {(p.get("address") or "").strip().lower() for p in rows if p.get("address")}
    return docs, len(rows), len(addrs) or len(rows)


def known_properties() -> list[str]:
    people = load_json(HOMEOWNERS_PATH, {"people": []})
    out = []
    for p in people.get("people") or []:
        if p.get("address"):
            out.append(p["address"])
        for n in p.get("names") or []:
            out.append(n)
    return out


def property_match(text: str) -> str:
    blob = (text or "").lower()
    for item in known_properties():
        if item and item.lower() in blob:
            return item
    return ""


def private_lead_paths() -> list[Path]:
    paths = [WAR_ROOM_COLONY / "private-leads.json"]
    local = COLONY / "private-leads.json"
    if os.environ.get("GITHUB_ACTIONS") != "true":
        paths.append(local)
    return paths


def suppression_paths() -> list[Path]:
    return [
        WAR_ROOM_COLONY / "suppression.json",
        COLONY / "suppression.json",
    ]


def staging_paths() -> list[Path]:
    return [
        WAR_ROOM_COLONY / "private-staging.json",
        COLONY / "private-staging.json",
    ]


def recruiter_state_paths() -> list[Path]:
    return [
        WAR_ROOM_COLONY / "recruiter-state.json",
        COLONY / "recruiter-state.json",
    ]


def household_private_paths() -> list[Path]:
    return [
        WAR_ROOM_COLONY / "private-households.json",
        COLONY / "private-households.json",
    ]


def visit_paths() -> list[Path]:
    return [
        WAR_ROOM_COLONY / "private-visits.json",
        COLONY / "private-visits.json",
    ]


def load_households_private() -> dict:
    merged = {"households": []}
    known = set()
    for p in household_private_paths():
        row = load_json(p, {})
        for h in row.get("households") or []:
            hid = h.get("id")
            if hid and hid not in known:
                merged["households"].append(h)
                known.add(hid)
    env = os.environ.get("COLONY_HOUSEHOLDS_JSON") or ""
    if env.strip():
        try:
            row = json.loads(env)
            for h in row.get("households") or []:
                hid = h.get("id")
                if hid and hid not in known:
                    merged["households"].append(h)
                    known.add(hid)
        except json.JSONDecodeError:
            pass
    return merged


def load_phone_index() -> dict[str, str]:
    """Map +1XXXXXXXXXX -> household_id from COLONY_PHONE_INDEX.

    Compact GitHub secret for GHA inbound matching. Never prints numbers.
    """
    book: dict[str, str] = {}
    raw = (os.environ.get("COLONY_PHONE_INDEX") or "").strip()
    if not raw:
        return book
    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        return book
    src = data
    if isinstance(data, dict):
        if isinstance(data.get("index"), dict):
            src = data["index"]
        elif isinstance(data.get("phones"), dict):
            src = data["phones"]
    if not isinstance(src, dict):
        return book
    for phone, hid in src.items():
        hid_s = str(hid or "").strip()
        if not hid_s:
            continue
        digits = "".join(ch for ch in str(phone) if ch.isdigit())
        if len(digits) == 11 and digits.startswith("1"):
            digits = digits[1:]
        if len(digits) == 10:
            book["+1" + digits] = hid_s
    return book


def save_households_private(data: dict) -> None:
    data = dict(data)
    data["updated"] = iso()
    data["note"] = "PRIVATE. Emails, phones, and social URLs. Do not commit."
    for p in household_private_paths():
        try:
            p.parent.mkdir(parents=True, exist_ok=True)
            save_json(p, data)
        except OSError:
            continue


def load_visits() -> dict:
    data = {"events": []}
    for p in visit_paths():
        if p.exists():
            row = load_json(p, {})
            data["events"].extend(row.get("events") or [])
    env = os.environ.get("COLONY_VISITS_JSON") or ""
    if env.strip():
        try:
            row = json.loads(env)
            data["events"].extend(row.get("events") or [])
        except json.JSONDecodeError:
            pass
    return data


def bump_status(current: str, incoming: str) -> str:
    cur = current or "NOT_REACHED"
    nxt = incoming or cur
    if STATUS_RANK.get(nxt, 0) >= STATUS_RANK.get(cur, 0):
        return nxt
    return cur


def folder_url(household_id: str) -> str:
    return f"{CANONICAL}carolcorp/?h={household_id}#find-your-name"


def fill_secondary(address: str) -> str:
    return TEMPLATE_SECONDARY.replace("[address]", address or "the recorded property")


def load_suppression() -> dict:
    data = {"emails": [], "phones": [], "urls": []}
    for p in suppression_paths():
        if p.exists():
            row = load_json(p, {})
            for k in data:
                data[k].extend(row.get(k) or [])
    env = os.environ.get("COLONY_SUPPRESSION_JSON") or ""
    if env.strip():
        try:
            row = json.loads(env)
            for k in data:
                data[k].extend(row.get(k) or [])
        except json.JSONDecodeError:
            pass
    for k in data:
        data[k] = sorted({str(x).strip().lower() for x in data[k] if str(x).strip()})
    return data


def is_suppressed(lead: dict, book: dict | None = None) -> bool:
    book = book or load_suppression()
    email = str(lead.get("email") or "").strip().lower()
    phone = str(lead.get("phone") or "").strip().lower()
    url = str(lead.get("url") or "").strip().lower()
    if email and email in book["emails"]:
        return True
    if phone and phone in book["phones"]:
        return True
    if url and url in book["urls"]:
        return True
    return False


def merge_leads(existing: list, fresh: list) -> list:
    known = {row.get("id") for row in existing if row.get("id")}
    out = list(existing)
    for row in fresh:
        rid = row.get("id")
        if not rid or rid in known:
            continue
        out.append(row)
        known.add(rid)
    return out


def save_private_leads(leads: list) -> None:
    payload = {
        "note": "PRIVATE. Do not commit. Recruiter reads outreach=true rows only.",
        "updated": iso(),
        "leads": leads,
    }
    for p in private_lead_paths():
        try:
            p.parent.mkdir(parents=True, exist_ok=True)
            save_json(p, payload)
        except OSError:
            continue


def load_private_leads() -> list:
    merged: list = []
    for p in private_lead_paths():
        row = load_json(p, {})
        merged = merge_leads(merged, row.get("leads") or [])
    env = os.environ.get("COLONY_LEADS_JSON") or ""
    if env.strip():
        try:
            row = json.loads(env)
            merged = merge_leads(merged, row.get("leads") or [])
        except json.JSONDecodeError:
            pass
    return merged


def post_webhook(leads: list) -> str:
    url = (os.environ.get("COLONY_LEADS_WEBHOOK") or "").strip()
    if not url or not leads:
        return ""
    payload = json.dumps({"at": iso(), "count": len(leads), "leads": leads}).encode()
    req = urllib.request.Request(
        url,
        data=payload,
        headers={"Content-Type": "application/json", "User-Agent": UA},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            resp.read()
        return "posted"
    except (urllib.error.URLError, OSError, TimeoutError) as exc:
        return f"webhook failed: {exc}"


def load_public() -> dict:
    data = load_json(
        PUBLIC_PATH,
        {
            "updated": None,
            "hunter": {},
            "recruiter": {},
            "builder": {},
            "guard": {},
            "colony": {},
            "scans": [],
        },
    )
    return data


def refresh_colony_size(public: dict) -> dict:
    docs, homeowners, properties = wall_counts()
    colony = public.get("colony") or {}
    snap = colony.get("snapshot_week") or {}
    try:
        snap_at = datetime.fromisoformat(str(snap.get("at") or "1970-01-01T00:00:00Z").replace("Z", "+00:00"))
    except ValueError:
        snap_at = datetime(1970, 1, 1, tzinfo=timezone.utc)
    if now() - snap_at >= timedelta(days=7) or not snap:
        if snap:
            colony["wow"] = {
                "documents": docs - int(snap.get("documents") or docs),
                "homeowners": homeowners - int(snap.get("homeowners") or homeowners),
                "properties": properties - int(snap.get("properties") or properties),
            }
        else:
            colony["wow"] = {"documents": 0, "homeowners": 0, "properties": 0}
        colony["snapshot_week"] = {
            "at": iso(),
            "documents": docs,
            "homeowners": homeowners,
            "properties": properties,
        }
    colony["documents"] = docs
    colony["homeowners"] = homeowners
    colony["properties"] = properties
    public["colony"] = colony
    return public


def refresh_guard(public: dict) -> dict:
    log = load_json(CHALLENGE_LOG, {"exchanges": []})
    n = len(log.get("exchanges") or [])
    guard = public.get("guard") or {}
    guard["challenges"] = n
    guard["rebutted"] = n
    public["guard"] = guard
    return public


def leads_found_week(scans: list) -> int:
    cutoff = now() - timedelta(days=7)
    total = 0
    for row in scans:
        try:
            at = datetime.fromisoformat(str(row.get("at") or "").replace("Z", "+00:00"))
        except ValueError:
            continue
        if at >= cutoff:
            total += int(row.get("hits") or 0)
    return total


def write_admin_desk(public: dict, leads: list, staging: list | None = None) -> Path | None:
    staging = staging or []
    try:
        WAR_ROOM_COLONY.mkdir(parents=True, exist_ok=True)
    except OSError:
        return None
    dest = WAR_ROOM_COLONY / "desk.html"
    rows = []
    for lead in leads[:200]:
        rows.append(
            "<tr>"
            f"<td>{_h(lead.get('id'))}</td>"
            f"<td>{_h(lead.get('kind'))}</td>"
            f"<td>{_h(lead.get('source'))}</td>"
            f"<td>{_h(lead.get('name'))}</td>"
            f"<td>{_h(lead.get('location') or lead.get('address'))}</td>"
            f"<td>{_h(lead.get('entity'))}</td>"
            f"<td>{_h(lead.get('status'))}</td>"
            f"<td>{_h(lead.get('outreach'))}</td>"
            "</tr>"
        )
    table = "\n".join(rows) or "<tr><td colspan='8'>No private leads yet.</td></tr>"
    hold = sum(1 for s in staging if s.get("status") == "holding")
    html = f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Colony desk (private)</title>
<style>
body {{ font: 15px/1.45 -apple-system, Helvetica, sans-serif; margin: 2rem; color: #121212; }}
table {{ border-collapse: collapse; width: 100%; }}
th, td {{ border-bottom: 1px solid #ddd; text-align: left; padding: 0.4rem 0.5rem; font-size: 0.85rem; }}
.note {{ background: #111; color: #fff; padding: 0.8rem 1rem; }}
</style>
</head>
<body>
<p class="note">PRIVATE. Not on GitHub Pages. Lead names stay off the public site.</p>
<p>Updated { _h(public.get("updated")) }. Wall { _h((public.get("colony") or {}).get("documents")) } documents.
Staging {len(staging)} ({hold} holding).</p>
<h1>Private lead queue</h1>
<table>
<thead><tr><th>id</th><th>kind</th><th>source</th><th>name</th><th>location</th><th>entity</th><th>status</th><th>outreach</th></tr></thead>
<tbody>
{table}
</tbody>
</table>
</body>
</html>
"""
    dest.write_text(html)
    return dest


def _h(value) -> str:
    return (
        str("" if value is None else value)
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )
