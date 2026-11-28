#!/usr/bin/env python3
"""Copy CarolCorp wall PDFs from SYKES_ARSENAL_BACKUP and write wall + homeowner indexes.

Read-only on the backup. Skips Rule 408 names. Does not dump the full county tree.
"""
from __future__ import annotations

import csv
import json
import os
import re
import subprocess
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

SRC = Path("/Users/brad/Desktop/SYKES_ARSENAL_BACKUP")
COUNTY = SRC / "11_COUNTY_INSTRUMENTS"
UNIQUE = Path(
    "/Users/brad/WAR_ROOM/00_DELIVERABLES/2026-11-24/"
    "CarolCorp_County_Recordings_Evidence/Raw_CSV/Unique_Instruments.csv"
)
XLSX = Path("/Users/brad/WAR_ROOM/00_DELIVERABLES/2026-11-27/HOMEOWNER_TARGET_LIST.xlsx")
ROOT = Path(__file__).resolve().parents[1]
DST = ROOT / "files"
CONTENT = ROOT / "content"
MAX_BYTES = 99_000_000
SKIP_NAME = re.compile(
    r"(master_letter|demand_letter|settlement_terms|what_happens_next|"
    r"what_this_costs_you|letter_to_all|homeowner_target|homeowner_notifications)",
    re.I,
)
NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}

copied = 0
skipped: list[tuple[str, str]] = []


def land(src: Path, dest: Path) -> bool:
    global copied
    if not src.is_file():
        skipped.append(("missing", str(src)))
        return False
    if SKIP_NAME.search(src.name):
        skipped.append(("rule408", src.name))
        return False
    size = src.stat().st_size
    if size > MAX_BYTES:
        skipped.append(("too-big", f"{src.name} {size}"))
        return False
    dest.parent.mkdir(parents=True, exist_ok=True)
    env = os.environ.copy()
    env["COPYFILE_DISABLE"] = "1"
    subprocess.check_call(["cp", "-X", str(src), str(dest)], env=env)
    os.chmod(dest, 0o644)
    subprocess.call(["xattr", "-c", str(dest)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    copied += 1
    return True


def find_pdf(county: str, number: str) -> Path | None:
    folder = COUNTY / county
    if not folder.is_dir():
        return None
    hits = sorted(folder.glob(f"{number}_*.pdf"))
    if hits:
        return hits[0]
    hits = sorted(folder.glob(f"*{number}*.pdf"))
    return hits[0] if hits else None


def slug_party(s: str) -> str:
    s = (s or "").upper()
    s = re.sub(r"[^A-Z0-9]+", "-", s).strip("-")
    return s[:60] or "PARTY"


def nice_party(s: str) -> str:
    raw = re.sub(r"\s+", " ", (s or "").strip())
    u = raw.upper()
    table = {
        "PRIVATE MORTGAGE GROUP LLC": "PMG LLC",
        "PRIVATE MORTGAGE GROUP, LLC": "PMG LLC",
        "PMG FUND 1 LLC": "PMG Fund 1",
        "PMG FUND I LLC": "PMG Fund 1",
        "PMG FUND I, LLC": "PMG Fund 1",
        "CAROLCORP INC": "CarolCorp",
        "CAROLCORP, INC.": "CarolCorp",
        "ICM CAPITAL MARKETS INC": "ICM",
        "ICM CAPITAL MARKETS, INC.": "ICM",
        "FAMILY BENEFIT LIFE INSURANCE COMPANY": "FBLIC",
        "FAMILY BENEFIT LIFE INSURANCE CO": "FBLIC",
        "HOINVEST 400 LLC": "HOInvest400",
        "HOINVEST400 LLC": "HOInvest400",
        "SN SERVICING CORPORATION": "SN Servicing",
        "SN SERVICING CORP": "SN Servicing",
        "FIRST NATIONAL BANK OF AMERICA": "FNBA",
        "ADVANTA IRA SERVICES LLC": "Advanta IRA",
        "U.S. BANK TRUST NA": "U.S. Bank Trust NA",
        "US BANK TRUST NA": "U.S. Bank Trust NA",
    }
    if u in table:
        return table[u]
    return " ".join(w.capitalize() if w.lower() not in {"of", "and", "the"} else w.lower() for w in raw.split())


def legal_short(legal: str) -> str:
    if not legal:
        return ""
    name = re.search(r"Name:\s*([^,]+?)(?:\s+Lot:|\s+Block:|$)", legal)
    lot = re.search(r"Lot:\s*([A-Za-z0-9]+)", legal)
    blk = re.search(r"Block:\s*([A-Za-z0-9]+)", legal)
    town = re.search(r"Town(?:ship)?:\s*([A-Z0-9 ]+?)(?:\s+Name:|,|$)", legal)
    city = re.search(r"CITY:\s*([A-Z ]+)", legal, re.I)
    survey = re.search(r"Survey(?:\s*-)?\s*Name:\s*([^,]+)", legal, re.I)
    bits: list[str] = []
    if name:
        bits.append(name.group(1).strip().title())
    if lot:
        bits.append("Lot " + lot.group(1))
    if blk:
        bits.append("Blk " + blk.group(1))
    if survey:
        bits.append(survey.group(1).strip().title())
    loc = ""
    if town:
        loc = town.group(1).strip().title()
    elif city:
        loc = city.group(1).strip().title()
    if loc:
        bits.append(loc)
    return ", ".join(bits)


def load_unique() -> list[dict]:
    with UNIQUE.open(newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def hay_row(r: dict) -> str:
    return " | ".join(
        [
            r.get("Grantor") or "",
            r.get("Grantee") or "",
            r.get("Search_Name") or "",
            r.get("Query") or "",
        ]
    ).upper()


def item_from_row(r: dict, folder: str, dest_name: str, label: str) -> dict:
    county = r["County"]
    number = r["Instrument_Number"]
    src = find_pdf(county, number)
    dest = DST / "carolcorp" / folder / dest_name
    href = None
    if src and land(src, dest):
        href = f"files/carolcorp/{folder}/{dest_name}"
    elif dest.is_file():
        href = f"files/carolcorp/{folder}/{dest_name}"
    return {
        "id": f"{county}-{number}",
        "county": county,
        "number": number,
        "date": r.get("Recording_Date") or "",
        "grantor": r.get("Grantor") or "",
        "grantee": r.get("Grantee") or "",
        "legal": r.get("Legal_Description") or "",
        "label": label,
        "filename": dest_name,
        "href": href,
        "folder": folder,
    }


def label_transfer(number: str, grantor: str, grantee: str, legal: str, extra: str = "") -> str:
    bits = [number, f"{nice_party(grantor)} to {nice_party(grantee)}"]
    if extra:
        bits.append(extra)
    short = legal_short(legal)
    if short:
        bits.append(short)
    return " — ".join([bits[0], ", ".join(bits[1:])])


def existing(folder: str, number: str) -> str | None:
    d = DST / "carolcorp" / folder
    if not d.is_dir():
        return None
    for p in d.glob("*.pdf"):
        if number in p.name:
            return f"files/carolcorp/{folder}/{p.name}"
    return None


def col_row(cell_ref: str) -> tuple[int, int]:
    m = re.match(r"([A-Z]+)(\d+)", cell_ref)
    if not m:
        return 0, 0
    col, row = m.group(1), int(m.group(2))
    n = 0
    for ch in col:
        n = n * 26 + (ord(ch) - 64)
    return n - 1, row


def read_target_list() -> list[dict]:
    with zipfile.ZipFile(XLSX) as z:
        ss = ET.fromstring(z.read("xl/sharedStrings.xml"))
        strings = ["".join((t.text or "") for t in si.findall(".//m:t", NS)) for si in ss.findall("m:si", NS)]
        xml = ET.fromstring(z.read("xl/worksheets/sheet2.xml"))
        rows: dict[int, dict[int, str]] = {}
        for c in xml.findall(".//m:c", NS):
            ref = c.attrib.get("r")
            if not ref:
                continue
            col, row = col_row(ref)
            t = c.attrib.get("t")
            v = c.find("m:v", NS)
            val = ""
            if t == "s" and v is not None and v.text:
                val = strings[int(v.text)]
            elif v is not None:
                val = v.text or ""
            rows.setdefault(row, {})[col] = val
    headers = [rows[1].get(i, "") for i in range(40)]
    out = []
    for r in sorted(rows):
        if r == 1:
            continue
        d = rows[r]
        if not d.get(0):
            continue
        rec = {headers[i]: d.get(i, "") for i in range(len(headers)) if headers[i]}
        out.append(rec)
    return out


INST_RE = re.compile(r"\b(20\d{2}-\d{4,6}|20\d{10,15})\b")


def extract_instruments(text: str) -> list[str]:
    seen = []
    for m in INST_RE.finditer(text or ""):
        n = m.group(1)
        if n not in seen:
            seen.append(n)
    return seen


def extra_ok(extra: str) -> bool:
    u = (extra or "").upper()
    if not u or u.startswith("NONE ELSE") or u.startswith("NONE IN"):
        return False
    if "DIFFERENT LOT" in u or "DIFFERENT LEGAL" in u:
        return False
    keys = (
        "CANCELLATION",
        "CORRECTION",
        "FBLIC",
        "ADVANTA",
        "FIRST NATIONAL",
        "FNBA",
        "US BANK",
        "U.S. BANK",
        "CAROLCORP",
        "UNKNOWN",
        "USSERY",
        "PMG",
        "FUND 1",
    )
    return any(k in u for k in keys)


def display_address(situs: str, city: str, zipc: str) -> str:
    s = (situs or "").strip()
    if s.lower().startswith("collateral:"):
        s = re.sub(r"^Collateral:\s*", "", s, flags=re.I)
        s = s.split(" (street")[0].split(" — ")[0].split(". Mailing")[0]
    s = s.split(" (CAD")[0].split(" (situs")[0]
    city_zip = " ".join(p for p in [city, zipc] if p)
    if city and city.lower() not in s.lower():
        return f"{s}, {city_zip}".strip(", ")
    return s


def main() -> int:
    if not SRC.is_dir():
        print("Backup missing:", SRC)
        return 1
    if not UNIQUE.is_file():
        print("Unique_Instruments missing:", UNIQUE)
        return 1
    rows = load_unique()

    icm_from = [
        r
        for r in rows
        if "CAROLCORP" in (r.get("Grantor") or "").upper() and "ICM" in (r.get("Grantee") or "").upper()
    ]
    icm_to = [
        r
        for r in rows
        if "ICM" in (r.get("Grantor") or "").upper() and "FAMILY BENEFIT" in (r.get("Grantee") or "").upper()
    ]
    fblic_rel = [
        r
        for r in rows
        if ("FAMILY BENEFIT" in hay_row(r) or "FBLIC" in hay_row(r))
        and "RELEASE" in (r.get("Document_Type") or "").upper()
    ]
    hoi = [r for r in rows if "HOINVEST" in hay_row(r)]
    cc_fund = [
        r
        for r in rows
        if "CAROLCORP" in (r.get("Grantor") or "").upper() and "PMG FUND" in (r.get("Grantee") or "").upper()
    ]

    icm_items = []
    for r in icm_from:
        number = r["Instrument_Number"]
        extra = "Carol Ussery signatory"
        if r["County"] == "Dallas":
            extra = "Carol Ussery signatory, Amy Sayre notary"
        dest = f"{r['County']}-{number}-CarolCorp-to-ICM-assignment.pdf"
        icm_items.append(item_from_row(r, "icm", dest, label_transfer(number, r["Grantor"], r["Grantee"], r.get("Legal_Description") or "", extra)))
    icm_to_items = []
    for r in icm_to:
        number = r["Instrument_Number"]
        dest = f"{r['County']}-{number}-ICM-to-FBLIC-assignment.pdf"
        icm_to_items.append(item_from_row(r, "icm", dest, label_transfer(number, r["Grantor"], r["Grantee"], r.get("Legal_Description") or "")))

    fblic_items = []
    for r in fblic_rel:
        number = r["Instrument_Number"]
        grantee = slug_party(r.get("Grantee") or "release")
        dest = f"{r['County']}-{number}-FBLIC-release-{grantee}.pdf"
        extra = "wrong account number 0000315790" if number == "202100293843" else ""
        fblic_items.append(item_from_row(r, "fblic-releases", dest, label_transfer(number, r["Grantor"], r["Grantee"], r.get("Legal_Description") or "", extra)))

    hoi_items = []
    for r in hoi:
        number = r["Instrument_Number"]
        dest = f"{r['County']}-{number}-FBLIC-to-HOInvest400-transfer.pdf"
        hoi_items.append(item_from_row(r, "hoinvest400", dest, label_transfer(number, r["Grantor"], r["Grantee"], r.get("Legal_Description") or "", "HOInvest400 transfer")))

    cc_fund_items = []
    for r in cc_fund:
        number = r["Instrument_Number"]
        dest = f"{r['County']}-{number}-CarolCorp-to-PMG-Fund-1-assignment.pdf"
        cc_fund_items.append(item_from_row(r, "carolcorp-to-fund1", dest, label_transfer(number, r["Grantor"], r["Grantee"], r.get("Legal_Description") or "")))

    extras_spec = [
        ("Dallas", "202200084533", "fblic-releases", "Dallas-202200084533-Aguilera-to-FBLIC-assignment.pdf", "202200084533 — Aguilera to FBLIC, Town North Lot 14 Blk 3"),
        ("Dallas", "202400188325", "carolcorp-to-fund1", "Dallas-202400188325-CarolCorp-to-UNKNOWN-assignment.pdf", "202400188325 — CarolCorp to UNKNOWN, JD Snyder Survey 1349"),
    ]
    extra_items = []
    for county, number, folder, dest_name, label in extras_spec:
        src = find_pdf(county, number)
        dest = DST / "carolcorp" / folder / dest_name
        href = None
        if src and land(src, dest):
            href = f"files/carolcorp/{folder}/{dest_name}"
        extra_items.append(
            {
                "id": f"{county}-{number}",
                "county": county,
                "number": number,
                "label": label,
                "filename": dest_name,
                "href": href,
                "folder": folder,
            }
        )

    # 36 self-deals already on disk
    self_items = []
    assign_dir = DST / "carolcorp" / "assignments"
    pmg_rows = [
        r
        for r in rows
        if "PRIVATE MORTGAGE GROUP" in (r.get("Grantor") or "").upper()
        and "PMG FUND" in (r.get("Grantee") or "").upper()
    ]
    pmg_by_num = {r["Instrument_Number"]: r for r in pmg_rows}
    if assign_dir.is_dir():
        for p in sorted(assign_dir.glob("*.pdf")):
            m = re.search(r"(Dallas|Denton|Collin)-([0-9-]+)-", p.name)
            county = m.group(1) if m else ""
            number = m.group(2) if m else ""
            r = pmg_by_num.get(number, {})
            legal = r.get("Legal_Description") or ""
            extra = "Carol Ussery both sides"
            if number == "202600109521":
                extra = "Carol Ussery both sides, correction of first Vallejo assignment"
            if number == "202600136330":
                extra = "Carol Ussery both sides, Carcamo name on Aguilera legal"
            label = label_transfer(number, "PRIVATE MORTGAGE GROUP LLC", "PMG FUND 1 LLC", legal, extra)
            self_items.append(
                {
                    "id": f"{county}-{number}",
                    "county": county,
                    "number": number,
                    "label": label,
                    "filename": p.name,
                    "href": f"files/carolcorp/assignments/{p.name}",
                    "folder": "assignments",
                }
            )

    def glob_group(folder: str, tweak=None) -> list[dict]:
        items = []
        d = DST / "carolcorp" / folder
        if not d.is_dir():
            return items
        for p in sorted(d.glob("*.pdf")):
            m = re.search(r"(20\d{2}-\d{4,6}|20\d{10,15})", p.name)
            number = m.group(1) if m else ""
            label = p.stem.replace("-", " ")
            if number:
                label = f"{number} — {label.split(number, 1)[-1].strip(' -')}"
            if tweak:
                label = tweak(number, p.name, label)
            items.append(
                {
                    "id": p.stem,
                    "number": number,
                    "label": label,
                    "filename": p.name,
                    "href": f"files/carolcorp/{folder}/{p.name}",
                    "folder": folder,
                }
            )
        return items

    def ds_label(number, name, fallback):
        table = {
            "2025-27075": "2025-27075 — Zamora, PMG LLC to PMG Fund 1, Carol Ussery both sides, Sable Creek Lot 23 Blk O",
            "2026-11460": "2026-11460 — Zamora, Ussery as Member to PMG Fund 1, Sable Creek Lot 23 Blk O",
            "2026-11461": "2026-11461 — Zamora, Ussery as Member to U.S. Bank Trust NA trustee, Sable Creek Lot 23 Blk O",
            "202500093123": "202500093123 — Angon, PMG LLC to PMG Fund 1, Carol Ussery both sides, Star Crest Lot 14 Blk 8",
            "202500152479": "202500152479 — Angon, PMG LLC to Advanta IRA Services, Star Crest Lot 14 Blk 8",
            "202500227485": "202500227485 — Fuentes, PMG LLC to PMG Fund 1, Carol Ussery both sides, Cedardale Highlands Lot 20R2",
            "202500227453": "202500227453 — Fuentes, PMG LLC to FNBA same day, Cedardale Highlands (legal includes Block D)",
        }
        return table.get(number, fallback)

    def ts_label(number, name, fallback):
        table = {
            "202400223442": "202400223442 — Vallejo first PMG LLC to PMG Fund 1, Carol Ussery both sides, Hubbard Hill Lot 14R Blk 3",
            "202500047911": "202500047911 — Vallejo second PMG LLC to PMG Fund 1, Carol Ussery both sides, Hubbard Hill Lot 14R Blk 3",
            "202600106645": "202600106645 — Vallejo cancellation of the first assignment, PMG LLC to Vallejo Canar",
            "202600109521": "202600109521 — Vallejo correction of the first assignment, Carol Ussery both sides",
        }
        return table.get(number, fallback)

    def ns_label(number, name, fallback):
        table = {
            "202500043336": "202500043336 — Aguilera, PMG LLC to PMG Fund 1, Carol Ussery both sides, Town North Lot 14 Blk 3",
            "202600136330": "202600136330 — Carcamo name on Aguilera legal, PMG LLC to PMG Fund 1, Carol Ussery both sides",
        }
        return table.get(number, fallback)

    def sec_label(number, name, fallback):
        table = {
            "2023-05-08_SEC_PMG_Fund_I_Form_D.pdf": "SEC Form D — PMG Fund I, LLC, filed May 8, 2023, $0 sold, 0 investors, CIK 0001974172",
            "2024-04-08_SEC_PMG_Fund_I_Form_DA.pdf": "SEC Form D/A — PMG Fund I, LLC, filed April 8, 2024, still $0 sold, 0 investors",
            "2023-05-18_PMG_Fund_I_Webinar_Deck.pdf": "PMG Fund I webinar deck — May 18, 2023",
            "2023-03-30_Wayback_PMG_Investors_7to9pct.pdf": "Wayback — PMG investors page, 7 to 9 percent (March 30, 2023)",
            "2023-09-24_Wayback_PMG_Investors_10to11pct.pdf": "Wayback — PMG investors page, 10 to 11 percent (September 24, 2023)",
        }
        return table.get(name, fallback)

    double_items = glob_group("double-selling", ds_label)
    triple_items = glob_group("triple-stacking", ts_label)
    name_items = glob_group("name-swapping", ns_label)
    corr_items = glob_group("corrections")
    sn_items = glob_group("sn-self-dealing")
    notary_items = glob_group("notary")
    sec_items = glob_group("sec", lambda n, name, fb: sec_label(n, name, fb))
    scheme_items = glob_group("scheme")
    players_items = glob_group("players")

    # Vallejo cancellation already in triple-stacking; also live in county as 202600106645
    cancel_src = find_pdf("Dallas", "202600106645")
    if cancel_src:
        dest_name = "Dallas-202600106645-Vallejo-cancellation-of-first-assignment.pdf"
        dest = DST / "carolcorp" / "triple-stacking" / dest_name
        if not dest.is_file():
            land(cancel_src, dest)

    groups = [
        {
            "id": "self-dealing",
            "title": "36 self-dealing assignments — PMG LLC to PMG Fund 1",
            "lede": "Carol L. Ussery signs both sides. Dallas 33, Denton 3. Clerk unofficial copies.",
            "items": self_items,
        },
        {
            "id": "carolcorp-icm",
            "title": "CarolCorp to ICM",
            "lede": "Four recorded assignments. Church Road is assigned twice. Same calendar day as the Denton Griffin Parc pair: May 19, 2021.",
            "items": icm_items,
        },
        {
            "id": "icm-fblic",
            "title": "ICM to FBLIC",
            "lede": "Three recorded assignments on the same three properties: Church Road, Griffin Parc, Creeks Willow Bend.",
            "items": icm_to_items,
        },
        {
            "id": "fblic-releases",
            "title": "FBLIC releases",
            "lede": "Every Family Benefit Life Insurance Company release in the three-county unique index, plus the Aguilera-to-FBLIC assignment that sits on a Fund 1 household.",
            "items": fblic_items + [x for x in extra_items if x["number"] == "202200084533"],
        },
        {
            "id": "hoinvest400",
            "title": "HOInvest400 transfers",
            "lede": "FBLIC to HOInvest400 LLC. Twenty recorded transfers and assignments.",
            "items": hoi_items,
        },
        {
            "id": "carolcorp-fund1",
            "title": "CarolCorp to PMG Fund 1",
            "lede": "Recorded CarolCorp Inc. assignments into Fund 1, plus the Carbajal CarolCorp-to-UNKNOWN face on the same JD Snyder tract later self-dealt into Fund 1.",
            "items": cc_fund_items + [x for x in extra_items if x["number"] == "202400188325"],
        },
        {
            "id": "double-selling",
            "title": "Double-selling — Zamora, Angon, Fuentes",
            "lede": "The same paper assigned to more than one vehicle.",
            "items": double_items,
        },
        {
            "id": "triple-stacking",
            "title": "Triple-stacking — Vallejo",
            "lede": "Three layers on Hubbard Hill, plus the cancellation and the correction.",
            "items": triple_items,
        },
        {
            "id": "name-swapping",
            "title": "Name-swapping — Carcamo / Aguilera",
            "lede": "Identity movement on the recorded chain.",
            "items": name_items,
        },
        {
            "id": "corrections",
            "title": "Recorded corrections and cancellations",
            "lede": "HSTX / CarolCorp / PMG correction affidavits and the Vallejo cancellation.",
            "items": corr_items,
        },
        {
            "id": "sn-self-dealing",
            "title": "SN Servicing self-dealing",
            "lede": "Recorded instruments where SN Servicing appears on both sides.",
            "items": sn_items,
        },
        {
            "id": "notary",
            "title": "Notary defects",
            "lede": "Wrong-county acknowledgments and blank notary blocks that still recorded.",
            "items": notary_items,
        },
        {
            "id": "sec-form-d",
            "title": "SEC Form D and Fund I public filings",
            "lede": "EDGAR Form D and D/A for PMG Fund I, LLC (CIK 0001974172) plus archived investor pages. Form D prints $0 sold and 0 investors. A member list is not in SYKES_ARSENAL_BACKUP.",
            "items": sec_items,
        },
        {
            "id": "enterprise",
            "title": "Enterprise records",
            "lede": "Scheme map, pipeline sheet, and named-player documents already loaded from the backup.",
            "items": scheme_items + players_items,
        },
    ]

    wall = {
        "note": "Public-record PDFs copied from SYKES_ARSENAL_BACKUP. Rule 408 letters are not on this wall. SOS filings, NMLS 244917, and a Fund 1 member list are not in that backup.",
        "missing": [
            "Texas SOS filings for CarolCorp Inc, PMG, PMG Fund 1, PMG Fund Manager LLC, August REI, HOInvest400 — not in SYKES_ARSENAL_BACKUP",
            "Carol Ussery NMLS 244917 disciplinary PDF — not in SYKES_ARSENAL_BACKUP",
            "PMG Fund 1 member list — not in SYKES_ARSENAL_BACKUP; Form D prints 0 investors",
        ],
        "groups": groups,
    }

    # Homeowners
    people_src = read_target_list()
    # number -> wall item
    by_number: dict[str, dict] = {}
    for g in groups:
        for it in g["items"]:
            n = it.get("number") or ""
            if n and n not in by_number:
                by_number[n] = it

    people = []
    for rec in people_src:
        asg_text = rec.get("PMG_Fund1_assignments") or ""
        extra_text = rec.get("Extra_pipeline_instruments") or ""
        numbers = extract_instruments(asg_text)
        if extra_ok(extra_text):
            for n in extract_instruments(extra_text):
                if n not in numbers:
                    numbers.append(n)
        docs = []
        seen_href = set()
        for n in numbers:
            it = by_number.get(n)
            if not it or not it.get("href"):
                continue
            if it["href"] in seen_href:
                continue
            seen_href.add(it["href"])
            docs.append(
                {
                    "number": n,
                    "label": it["label"],
                    "href": it["href"],
                    "filename": it.get("filename") or "",
                }
            )
        def clean_name(n: str) -> str:
            n = re.sub(r"\s*/\s*Karla \(CAD\)", "", n or "")
            n = re.sub(r"\s*\(CAD\)", "", n)
            n = re.sub(r"\s*/\s*Erick Daniel \(tax\)", "", n)
            n = re.sub(r"\s*/\s*mailing.*$", "", n, flags=re.I)
            return n.strip(" /")

        names = [clean_name(rec.get("Homeowner_1") or "")]
        if rec.get("Homeowner_2"):
            names.append(clean_name(rec["Homeowner_2"]))
        address = display_address(rec.get("Situs") or "", rec.get("City") or "", rec.get("ZIP") or "")
        hay = " ".join(
            [
                *names,
                rec.get("CAD_owner_2026") or "",
                address,
                rec.get("Situs") or "",
                rec.get("City") or "",
                rec.get("ZIP") or "",
                rec.get("County") or "",
                rec.get("Legal") or "",
                " ".join(numbers),
            ]
        ).lower()
        people.append(
            {
                "id": re.sub(r"[^a-z0-9]+", "-", names[0].lower()).strip("-"),
                "names": [n for n in names if n],
                "address": address,
                "city": rec.get("City") or "",
                "zip": rec.get("ZIP") or "",
                "county": rec.get("County") or "",
                "legal": rec.get("Legal") or "",
                "instruments": numbers,
                "docs": docs,
                "hay": hay,
            }
        )

    homeowners = {
        "note": "Names and addresses come from recorded PMG LLC to PMG Fund 1 assignments and the county index. This page is a public-record lookup. It is not a solicitation.",
        "people": people,
    }

    CONTENT.mkdir(parents=True, exist_ok=True)
    (CONTENT / "wall.json").write_text(json.dumps(wall, indent=2) + "\n")
    (CONTENT / "homeowners.json").write_text(json.dumps(homeowners, indent=2) + "\n")

    n_docs = sum(len(g["items"]) for g in groups)
    n_live = sum(1 for g in groups for it in g["items"] if it.get("href"))
    print(f"Copied {copied} files")
    print(f"Skipped {len(skipped)}")
    for reason, name in skipped[:40]:
        print(f"  {reason}: {name}")
    if len(skipped) > 40:
        print(f"  ... {len(skipped) - 40} more")
    print(f"Wall groups {len(groups)} items {n_docs} live {n_live}")
    print(f"Homeowners {len(people)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
