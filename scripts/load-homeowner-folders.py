#!/usr/bin/env python3
"""Fill each Find Your Name card with that property's clerk-pulled PDFs.

Same bytes as the wall. No second copy. Does not rewrite wall.json.
"""
from __future__ import annotations

import csv
import json
import re
import unicodedata
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONTENT = ROOT / "content"
UNIQUE = Path(
    "/Users/brad/WAR_ROOM/00_DELIVERABLES/2026-11-24/"
    "CarolCorp_County_Recordings_Evidence/Raw_CSV/Unique_Instruments.csv"
)

STOP = {
    "SUBDIVISION",
    "NAME",
    "TOWN",
    "TOWNSHIP",
    "CITY",
    "LOT",
    "LT",
    "BLOCK",
    "BLK",
    "CBLK",
    "REFERENCE",
    "SURVEY",
    "SUR",
    "ACRES",
    "ACS",
    "AC",
    "NCB",
    "ABSTRACT",
    "ABST",
    "PG",
    "PAGE",
    "TR",
    "TRACT",
    "REV",
    "REVISED",
    "ADDN",
    "ADDITION",
    "ADD",
    "ADDDN",
    "PHASE",
    "PH",
    "SEC",
    "SECTION",
    "INST",
    "INSTALLMENT",
    "NO",
    "NUMBER",
    "FIRST",
    "SECOND",
    "THIRD",
    "FOURTH",
    "FIFTH",
    "SIXTH",
    "SEVENTH",
    "EIGHTH",
    "NINTH",
    "TENTH",
    "OF",
    "THE",
    "AND",
    "PT",
    "PART",
    "SEE",
    "INSTRUMENT",
    "PROPERTY",
    "NA",
    "HIS",
    "DOT",
    "DEFECTIVE",
    "ASG",
    "RECORDED",
    "ON",
    "HAS",
    "FUND",
    "OMITS",
}

COMMON_SURNAME = {
    "HERNANDEZ",
    "RODRIGUEZ",
    "GARCIA",
    "SANCHEZ",
    "CRUZ",
    "MARTINEZ",
    "PEREZ",
    "LOPEZ",
    "DIAZ",
    "MENDEZ",
    "VILLA",
    "DELGADO",
    "MENDOZA",
    "GONZALEZ",
    "RAMIREZ",
    "CANALES",
    "LEON",
    "VALLE",
    "JUAREZ",
    "RIVERA",
    "CHAVEZ",
    "FUENTES",
    "DE",
}

KIND_MAP = [
    (r"DEED OF TRUST", "Deed of Trust"),
    (r"CANCELLATION", "Cancellation"),
    (r"CORRECTION", "Correction"),
    (r"POWER OF ATTORNEY", "Power of Attorney"),
    (r"LIS PENDENS", "Lis Pendens"),
    (r"MODIFICATION", "Modification"),
    (r"APPOINTMENT|SUBSTITUTE TRUST", "Appointment"),
    (r"RELEASE", "Release"),
    (r"ASSIGNMENT|TRANSFER OF LIEN", "Assignment"),
    (r"WARRANTY DEED|TRUSTEE DEED|\bDEED\b", "Deed"),
    (r"AFFIDAVIT", "Affidavit"),
]

KIND_ORDER = [
    "Deed of Trust",
    "Deed",
    "Assignment",
    "Correction",
    "Cancellation",
    "Release",
    "Appointment",
    "Affidavit",
    "Lis Pendens",
    "Modification",
    "Power of Attorney",
    "Other",
]


def fold(s: str) -> str:
    s = unicodedata.normalize("NFKD", s or "")
    s = "".join(c for c in s if not unicodedata.combining(c))
    s = s.upper().replace("&", " AND ").replace("/", " ").replace("-", " ")
    s = re.sub(r"[^A-Z0-9 ]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def clip_legal(legal: str) -> str:
    s = legal or ""
    s = re.split(r"\s*\(|\.\s*CAD|\.\s*Defective|\s+DCAD:", s, maxsplit=1)[0]
    return s.strip(" .,")


def parse_legal(legal: str) -> dict:
    t = fold(clip_legal(legal))
    lot = ""
    blk = ""
    m = re.search(r"\b(?:LOT|LT)\s+([A-Z0-9]+)", t)
    if m:
        lot = m.group(1)
    m = re.search(r"\b(?:BLOCK|BLK|CBLK)\s+([A-Z0-9]+)", t)
    if m:
        blk = m.group(1)
    tokens = [
        w
        for w in t.split()
        if w not in STOP and w != lot and w != blk and not (w.isdigit() and len(w) < 5)
    ]
    return {"lot": lot, "blk": blk, "tokens": tokens, "raw": t}


def overlap(a: list[str], b: list[str]) -> int:
    return len(set(a) & set(b))


def kind_of(dtype: str, label: str = "") -> str:
    blob = f"{dtype} {label}".upper()
    for pat, kind in KIND_MAP:
        if re.search(pat, blob):
            return kind
    return "Other"


def needles_for(names: list[str]) -> list[str]:
    """Surnames and two-token tails only. No middle names, no first+common-last."""
    out: list[str] = []
    for nm in names:
        parts = [p for p in fold(nm).split() if len(p) >= 2]
        if not parts:
            continue
        last = parts[-1]
        if len(parts) >= 2:
            out.append(" ".join(parts[-2:]))
        if last not in COMMON_SURNAME and len(last) >= 5:
            out.append(last)
        if len(parts) >= 2 and last in COMMON_SURNAME:
            out.append(parts[0] + " " + last)
    seen = set()
    uniq = []
    for n in sorted(out, key=len, reverse=True):
        if n and n not in seen and len(n) >= 4:
            seen.add(n)
            uniq.append(n)
    return uniq


def name_in_parties(needles: list[str], parties: str) -> bool:
    padded = f" {parties} "
    for n in needles:
        if f" {n} " in padded:
            return True
    return False


def legal_match(person_legal: dict, row_legal: dict) -> bool:
    ov = overlap(person_legal["tokens"], row_legal["tokens"])
    p_lot, r_lot = person_legal["lot"], row_legal["lot"]
    p_blk, r_blk = person_legal["blk"], row_legal["blk"]
    if p_lot and r_lot and p_blk and r_blk:
        return p_lot == r_lot and p_blk == r_blk and ov >= 1
    if p_lot and r_lot and (not p_blk or not r_blk):
        return p_lot == r_lot and ov >= 2
    if not p_lot and not p_blk:
        return ov >= 2
    return False


def weak_legal_name_match(person_legal: dict, row_legal: dict, needles: list[str], parties: str) -> bool:
    """DOT with subdivision only, no lot/block on the instrument."""
    if row_legal["lot"] or row_legal["blk"]:
        return False
    if overlap(person_legal["tokens"], row_legal["tokens"]) < 2:
        return False
    return name_in_parties(needles, parties)


def empty_legal(raw: str) -> bool:
    t = fold(raw)
    return t in {"", "SEE INSTRUMENT", "N A", "NA", "NO PROPERTY"}


def pick_wall(items: list[tuple[str, dict]]) -> dict:
    for gid, it in items:
        if gid.startswith("county-") and it.get("href"):
            return it
    for _, it in items:
        if it.get("href"):
            return it
    return items[0][1]


def doc_from_item(it: dict, number: str, kind: str, county: str, dtype: str) -> dict:
    rec = {
        "number": number,
        "kind": kind,
        "label": it.get("label") or f"{number} — {kind}",
        "href": it.get("href") or "",
        "filename": it.get("filename") or "",
        "county": it.get("county") or county,
    }
    if it.get("grantor"):
        rec["grantor"] = it["grantor"]
    if it.get("grantee"):
        rec["grantee"] = it["grantee"]
    if it.get("legal"):
        rec["legal"] = it["legal"]
    if dtype:
        rec["type"] = dtype
    return rec


def main() -> int:
    homeowners = json.loads((CONTENT / "homeowners.json").read_text())
    wall = json.loads((CONTENT / "wall.json").read_text())
    by_num: dict[str, list[tuple[str, dict]]] = defaultdict(list)
    for g in wall.get("groups") or []:
        gid = g.get("id") or ""
        for it in g.get("items") or []:
            n = it.get("number") or ""
            if n:
                by_num[n].append((gid, it))

    rows = []
    with UNIQUE.open(newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            rows.append(r)

    parsed_rows = []
    csv_by_num: dict[str, dict] = {}
    for r in rows:
        number = r.get("Instrument_Number") or ""
        if number and number not in csv_by_num:
            csv_by_num[number] = r
        parsed_rows.append(
            {
                "row": r,
                "legal": parse_legal(r.get("Legal_Description") or ""),
                "parties": fold((r.get("Grantor") or "") + " " + (r.get("Grantee") or "")),
                "empty": empty_legal(r.get("Legal_Description") or ""),
            }
        )

    people = homeowners.get("people") or []
    summary = []
    for p in people:
        pl = parse_legal(p.get("legal") or "")
        needles = needles_for(p.get("names") or [])
        matched: dict[str, dict] = {}

        for rec in parsed_rows:
            r = rec["row"]
            number = r.get("Instrument_Number") or ""
            if not number:
                continue
            hit = legal_match(pl, rec["legal"])
            if not hit and rec["empty"] and name_in_parties(needles, rec["parties"]):
                hit = True
            if not hit and weak_legal_name_match(pl, rec["legal"], needles, rec["parties"]):
                hit = True
            if not hit:
                continue
            items = by_num.get(number)
            if not items:
                continue
            it = pick_wall(items)
            dtype = (r.get("Document_Type") or "").strip()
            matched[number] = doc_from_item(
                it, number, kind_of(dtype, it.get("label") or ""), r.get("County") or "", dtype
            )

        # Keep already-curated docs whose number is not in the new match set
        # only if they still have a wall file. Prefer county when the number matches.
        for old in p.get("docs") or []:
            n = old.get("number") or ""
            if not n or n in matched:
                continue
            src = csv_by_num.get(n) or {}
            dtype = (src.get("Document_Type") or "").strip()
            items = by_num.get(n)
            if items:
                it = pick_wall(items)
                matched[n] = doc_from_item(
                    it,
                    n,
                    kind_of(dtype, it.get("label") or old.get("label") or ""),
                    src.get("County") or p.get("county") or "",
                    dtype,
                )
            elif old.get("href"):
                matched[n] = {
                    "number": n,
                    "kind": kind_of(dtype, old.get("label") or ""),
                    "label": old.get("label") or n,
                    "href": old.get("href") or "",
                    "filename": old.get("filename") or "",
                    "county": src.get("County") or p.get("county") or "",
                }

        def sort_key(d: dict):
            k = d.get("kind") or "Other"
            try:
                ki = KIND_ORDER.index(k)
            except ValueError:
                ki = len(KIND_ORDER)
            return (ki, d.get("number") or "")

        docs = sorted(matched.values(), key=sort_key)
        numbers = [d["number"] for d in docs if d.get("number")]
        hay = " ".join(
            [
                *(p.get("names") or []),
                p.get("address") or "",
                p.get("city") or "",
                p.get("zip") or "",
                p.get("county") or "",
                p.get("legal") or "",
                " ".join(numbers),
                " ".join(d.get("kind") or "" for d in docs),
                " ".join(d.get("label") or "" for d in docs),
            ]
        ).lower()
        p["instruments"] = numbers
        p["docs"] = docs
        p["hay"] = hay
        kinds = defaultdict(int)
        for d in docs:
            kinds[d.get("kind") or "Other"] += 1
        summary.append((p["id"], len(docs), dict(kinds), numbers))

    homeowners["note"] = (
        "Names and addresses come from recorded PMG LLC to PMG Fund 1 assignments "
        "and the county index. Each household folder is the clerk-pulled instruments "
        "on that property — the same PDFs as the wall, grouped by this house. "
        "This page is a public-record lookup. It is not a solicitation."
    )
    (CONTENT / "homeowners.json").write_text(json.dumps(homeowners, indent=2) + "\n")

    print(f"Homeowners {len(people)}")
    total = 0
    for pid, n, kinds, numbers in summary:
        total += n
        kind_s = ", ".join(f"{k} {v}" for k, v in kinds.items())
        print(f"  {pid:40} {n:3}  {kind_s}")
    print(f"Folder docs {total} (shared wall hrefs, not copied)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
