#!/usr/bin/env python3
"""Copy remaining SYKES_ARSENAL_BACKUP files onto the CarolCorp wall.

Read-only on the backup. Skips Rule 408. Splits the 100.9 MB 4A SEC exhibit.
Keeps existing wall shelves and homeowners.json. Idempotent copies.
"""
from __future__ import annotations

import csv
import hashlib
import json
import os
import re
import subprocess
from pathlib import Path

SRC = Path("/Users/brad/Desktop/SYKES_ARSENAL_BACKUP")
COUNTY_SRC = SRC / "11_COUNTY_INSTRUMENTS"
FORE_SRC = SRC / "10_FORECLOSURES"
UNIQUE = Path(
    "/Users/brad/WAR_ROOM/00_DELIVERABLES/2026-11-24/"
    "CarolCorp_County_Recordings_Evidence/Raw_CSV/Unique_Instruments.csv"
)
ROOT = Path(__file__).resolve().parents[1]
DST = ROOT / "files"
CONTENT = ROOT / "content"
MAX_BYTES = 99_000_000
SKIP_NAME = re.compile(
    r"(master_letter|demand_letter|settlement_terms|what_happens_next|"
    r"what_this_costs_you|letter_to_all)",
    re.I,
)

copied = 0
skipped: list[tuple[str, str]] = []


def sha256(path: Path, buf: int = 1024 * 1024) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while True:
            chunk = f.read(buf)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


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
    if dest.is_file() and dest.stat().st_size == size:
        return True
    dest.parent.mkdir(parents=True, exist_ok=True)
    env = os.environ.copy()
    env["COPYFILE_DISABLE"] = "1"
    subprocess.check_call(["cp", "-X", str(src), str(dest)], env=env)
    os.chmod(dest, 0o644)
    subprocess.call(["xattr", "-c", str(dest)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    copied += 1
    return True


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
    bits: list[str] = []
    if name:
        bits.append(name.group(1).strip().title())
    if lot:
        bits.append("Lot " + lot.group(1))
    if blk:
        bits.append("Blk " + blk.group(1))
    loc = ""
    if town:
        loc = town.group(1).strip().title()
    elif city:
        loc = city.group(1).strip().title()
    if loc:
        bits.append(loc)
    return ", ".join(bits)


def label_from_row(r: dict, fallback: str) -> str:
    number = r.get("Instrument_Number") or ""
    dtype = (r.get("Document_Type") or "").strip()
    grantor = nice_party(r.get("Grantor") or "")
    grantee = nice_party(r.get("Grantee") or "")
    short = legal_short(r.get("Legal_Description") or "")
    bits = [b for b in [dtype, f"{grantor} to {grantee}" if grantor or grantee else "", short] if b]
    if number and bits:
        return f"{number} — {', '.join(bits)}"
    return fallback


def label_from_name(name: str) -> str:
    stem = re.sub(r"\.[^.]+$", "", name)
    stem = stem.replace("_", " ").replace("-", " ")
    return re.sub(r"\s+", " ", stem).strip()


def item(id_: str, href: str, label: str, **extra) -> dict:
    rec = {
        "id": id_,
        "label": label,
        "filename": Path(href).name,
        "href": href,
        "folder": extra.pop("folder", Path(href).parent.name),
    }
    rec.update({k: v for k, v in extra.items() if v})
    return rec


def walk_files(root: Path):
    if not root.exists():
        return
    for p in root.rglob("*"):
        if p.is_file() and not p.name.startswith(".") and not p.name.startswith("._"):
            yield p


def classify_existing(rel: str) -> str | None:
    name = Path(rel).name
    if rel.startswith("files/press/"):
        keys = (
            "Referral",
            "Complaint",
            "Agency",
            "IC3",
            "HUD-OIG",
            "OCC-",
            "Texas-AG",
            "California-DRE",
            "submission",
            "whistleblower",
        )
        return "agency" if any(k.lower() in name.lower() or k in name for k in keys) else "prosecution"
    if rel.startswith("files/carolcorp/court/"):
        prefixes = (
            "Anderson",
            "Arkley",
            "CarolCorp_Public",
            "FBLIC_",
            "FirstTrinity",
            "HOInvest400_Public",
            "HSTXTitle",
            "ICM_",
            "PMG_Public",
            "PrestigeDefault",
            "SNServicing",
            "00_INDEX",
        )
        return "active-cases" if name.startswith(prefixes) else "exhibits"
    if rel.startswith("files/uwm/") or rel.startswith("files/rocket/"):
        return "exhibits"
    if rel.startswith("files/lawsuits/"):
        return "exhibits"
    if rel.startswith("files/carolcorp/scheme/"):
        return "enterprise"
    if rel.startswith("files/carolcorp/sec/"):
        return "sec-form-d"
    return None


def split_sec_exhibit() -> list[Path]:
    src = SRC / "05_UWM" / "4A_SEC_Exhibit_62pg.pdf"
    out_dir = DST / "carolcorp" / "sec"
    out_dir.mkdir(parents=True, exist_ok=True)
    parts = [
        (out_dir / "4A-SEC-Exhibit-62pg-pages-1-31.pdf", "1-31"),
        (out_dir / "4A-SEC-Exhibit-62pg-pages-32-62.pdf", "32-62"),
    ]
    made: list[Path] = []
    for dest, pages in parts:
        if dest.is_file() and dest.stat().st_size and dest.stat().st_size <= MAX_BYTES:
            made.append(dest)
            continue
        subprocess.check_call(["qpdf", "--empty", "--pages", str(src), pages, "--", str(dest)])
        os.chmod(dest, 0o644)
        subprocess.call(["xattr", "-c", str(dest)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        size = dest.stat().st_size
        if size > MAX_BYTES:
            skipped.append(("too-big-after-split", f"{dest.name} {size}"))
            dest.unlink()
            continue
        copied_note = dest.name
        print(f"split 4A -> {copied_note} {size / 1e6:.1f} MB")
        made.append(dest)
    return made


def main() -> int:
    if not SRC.is_dir():
        print("Backup missing:", SRC)
        return 1
    wall_path = CONTENT / "wall.json"
    wall = json.loads(wall_path.read_text())

    unique: dict[tuple[str, str], dict] = {}
    if UNIQUE.is_file():
        with UNIQUE.open(newline="", encoding="utf-8") as f:
            for r in csv.DictReader(f):
                unique[(r["County"], r["Instrument_Number"])] = r

    site_hash: dict[str, str] = {}
    for p in walk_files(DST):
        rel = "files/" + str(p.relative_to(DST)).replace("\\", "/")
        site_hash[sha256(p)] = rel

    # Remaining unique county instruments
    for county in ("Dallas", "Collin", "Denton"):
        folder = COUNTY_SRC / county
        if not folder.is_dir():
            continue
        for src in sorted(folder.iterdir()):
            if not src.is_file() or src.name.startswith(".") or src.name.startswith("._"):
                continue
            if SKIP_NAME.search(src.name):
                skipped.append(("rule408", src.name))
                continue
            digest = sha256(src)
            if digest in site_hash:
                continue
            dest = DST / "carolcorp" / "county" / county / src.name
            if land(src, dest):
                site_hash[digest] = "files/" + str(dest.relative_to(DST)).replace("\\", "/")
            if copied and copied % 100 == 0:
                print(f"copied {copied} ...")

    mp3 = SRC / "00_PRESS_PLAY.mp3"
    if mp3.is_file():
        dest = DST / "carolcorp" / "scheme" / "00-PRESS-PLAY.mp3"
        if sha256(mp3) not in site_hash and land(mp3, dest):
            site_hash[sha256(dest)] = "files/" + str(dest.relative_to(DST)).replace("\\", "/")

    sec_parts = split_sec_exhibit()
    for p in sec_parts:
        site_hash[sha256(p)] = "files/" + str(p.relative_to(DST)).replace("\\", "/")

    # Foreclosures whose bytes are still missing (should be rare after county copy)
    for county in ("Dallas", "Collin", "Denton"):
        folder = FORE_SRC / county
        if not folder.is_dir():
            continue
        for src in sorted(folder.iterdir()):
            if not src.is_file() or src.name.startswith("."):
                continue
            digest = sha256(src)
            if digest in site_hash:
                continue
            dest = DST / "carolcorp" / "county" / county / src.name
            if land(src, dest):
                site_hash[digest] = "files/" + str(dest.relative_to(DST)).replace("\\", "/")

    existing_href = {it.get("href") for g in wall["groups"] for it in g["items"] if it.get("href")}
    groups_by_id = {g["id"]: g for g in wall["groups"]}

    def add_group(gid: str, title: str, lede: str) -> dict:
        if gid in groups_by_id:
            return groups_by_id[gid]
        g = {"id": gid, "title": title, "lede": lede, "items": []}
        wall["groups"].append(g)
        groups_by_id[gid] = g
        return g

    def append_item(gid: str, rec: dict) -> None:
        href = rec.get("href")
        g = groups_by_id[gid]
        if href and any(it.get("href") == href for it in g["items"]):
            return
        g["items"].append(rec)

    county_meta = {
        "Dallas": ("county-dallas", "Dallas County recorded index", "Remaining Dallas clerk unofficial copies from the three-county pull. Pattern shelves above already hold the self-deals, FBLIC releases, ICM chain, and corrections."),
        "Collin": ("county-collin", "Collin County recorded index", "Remaining Collin clerk unofficial copies from the three-county pull."),
        "Denton": ("county-denton", "Denton County recorded index", "Remaining Denton clerk unofficial copies from the three-county pull."),
    }
    for county, (gid, title, lede) in county_meta.items():
        add_group(gid, title, lede)
        folder = DST / "carolcorp" / "county" / county
        if not folder.is_dir():
            continue
        for p in sorted(folder.iterdir()):
            if not p.is_file() or p.name.startswith("."):
                continue
            href = "files/" + str(p.relative_to(DST)).replace("\\", "/")
            if href in existing_href:
                continue
            m = re.match(r"^([^_]+)_(.+)\.pdf$", p.name, re.I)
            number = m.group(1) if m else ""
            dtype = m.group(2).replace("_", " ") if m else ""
            row = unique.get((county, number), {})
            fallback = f"{number} — {dtype}" if number else label_from_name(p.name)
            label = label_from_row(row, fallback) if row else fallback
            append_item(
                gid,
                item(
                    f"{county}-{number or p.stem}",
                    href,
                    label,
                    county=county,
                    number=number,
                    grantor=row.get("Grantor") or "",
                    grantee=row.get("Grantee") or "",
                    legal=row.get("Legal_Description") or "",
                    folder=f"county/{county}",
                ),
            )

    add_group(
        "foreclosures",
        "Foreclosure appointments",
        "Substitute-trustee appointments pulled as the foreclosure set. Same unofficial clerk PDFs as the county index, grouped here so a homeowner can see every appointment in one shelf.",
    )
    for county in ("Dallas", "Collin", "Denton"):
        folder = FORE_SRC / county
        if not folder.is_dir():
            continue
        for src in sorted(folder.iterdir()):
            if not src.is_file() or src.name.startswith("."):
                continue
            digest = sha256(src)
            href = site_hash.get(digest)
            if not href:
                continue
            m = re.match(r"^([^_]+)_(.+)\.pdf$", src.name, re.I)
            number = m.group(1) if m else ""
            row = unique.get((county, number), {})
            fallback = f"{number} — {county} substitute trustee appointment" if number else label_from_name(src.name)
            append_item(
                "foreclosures",
                item(
                    f"fc-{county}-{number or src.stem}",
                    href,
                    label_from_row(row, fallback) if row else fallback,
                    county=county,
                    number=number,
                    grantor=row.get("Grantor") or "",
                    grantee=row.get("Grantee") or "",
                    legal=row.get("Legal_Description") or "",
                    folder="foreclosures",
                ),
            )

    add_group("exhibits", "Decoded exhibits", "Labeled exhibits, payment decode, origination, wire-fraud section, and related PDFs loaded from the backup.")
    add_group("active-cases", "Cases against the enterprise", "Public-record sweeps and filed cases naming CarolCorp, PMG, SN Servicing, ICM, FBLIC, HOInvest400, HSTX, and Prestige Default.")
    add_group("agency", "Agency filings and referrals", "FBI, IC3, HUD OIG, SEC, Texas AG, county DA, OCC, and DRE filings loaded from the backup.")
    add_group("prosecution", "Prosecution examples", "DOJ and FBI mortgage-fraud sentencings and Texas task-force material.")

    sec_g = groups_by_id.get("sec-form-d")
    sec_labels = {
        "4A-SEC-Exhibit-62pg-pages-1-31.pdf": "SEC exhibit 4A pages 1–31 — split under GitHub’s 100 MB cap (source 62 pages, 100.9 MB)",
        "4A-SEC-Exhibit-62pg-pages-32-62.pdf": "SEC exhibit 4A pages 32–62 — split under GitHub’s 100 MB cap",
    }
    if sec_g:
        for p in sec_parts:
            href = "files/" + str(p.relative_to(DST)).replace("\\", "/")
            append_item("sec-form-d", item(p.stem, href, sec_labels.get(p.name, label_from_name(p.name)), folder="sec"))

    listed = {it.get("href") for g in wall["groups"] for it in g["items"] if it.get("href")}
    for p in walk_files(DST):
        rel = "files/" + str(p.relative_to(DST)).replace("\\", "/")
        if rel in existing_href or rel in listed:
            continue
        if p.name.startswith("4A-SEC-Exhibit"):
            continue
        gid = classify_existing(rel)
        if not gid:
            continue
        add_group(gid, gid, "")
        append_item(
            gid,
            item(
                re.sub(r"[^a-z0-9]+", "-", p.stem.lower()).strip("-"),
                rel,
                label_from_name(p.name),
                folder=p.parent.name,
            ),
        )
        listed.add(rel)

    wall["note"] = (
        "Public-record PDFs copied from SYKES_ARSENAL_BACKUP. Rule 408 letters are not on this wall. "
        "The 4A SEC exhibit is split into two PDFs because the source file is over GitHub’s 100 MB cap. "
        "SOS filings, NMLS 244917, and a Fund 1 member list are not in that backup."
    )
    wall["missing"] = [
        "Texas SOS filings for CarolCorp Inc, PMG, PMG Fund 1, PMG Fund Manager LLC, August REI, HOInvest400 — not in SYKES_ARSENAL_BACKUP",
        "Carol Ussery NMLS 244917 disciplinary PDF — not in SYKES_ARSENAL_BACKUP",
        "PMG Fund 1 member list — not in SYKES_ARSENAL_BACKUP; Form D prints 0 investors",
        "Rule 408 letters (master letter, demand letter, settlement terms, what happens next, what this costs you) — kept off this site",
    ]

    wall_path.write_text(json.dumps(wall, indent=2) + "\n")
    n_docs = sum(len(g["items"]) for g in wall["groups"])
    n_live = sum(1 for g in wall["groups"] for it in g["items"] if it.get("href"))
    print(f"Copied {copied} files")
    print(f"Skipped {len(skipped)}")
    for reason, name in skipped[:30]:
        print(f"  {reason}: {name}")
    print(f"Wall groups {len(wall['groups'])} items {n_docs} live {n_live}")
    for g in wall["groups"]:
        print(f"  {g['id']:18} {len(g['items']):5}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
