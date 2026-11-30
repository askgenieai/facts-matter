#!/usr/bin/env python3
"""First-page dump thumbs + scam-walk stills. Does not touch wall.json."""
from __future__ import annotations

import json
import subprocess
import sys
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

import pymupdf
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
FILES = ROOT / "files"
IMG_DUMP = ROOT / "img" / "dump"
IMG_WALK = ROOT / "img" / "walk"
WALL = ROOT / "content" / "wall.json"
OUT_JSON = ROOT / "data" / "dump-wall.json"

SKIP_GROUPS = {"county-dallas", "county-collin", "county-denton"}
SIGN_GROUPS = {"self-dealing"}
DUMP_MAX_W = 420
WALK_MAX_W = 1400

COUNTERS = {
    "case-exhibits": "YOU ARE LOOKING AT {n} COURT EXHIBITS FROM THE CAROLCORP CASE FILE",
    "self-dealing": "YOU ARE LOOKING AT {n} DOCUMENTS WHERE ONE PERSON SIGNS BOTH SIDES",
    "double-selling": "YOU ARE LOOKING AT {n} DOCUMENTS WHERE THE SAME PROPERTY WAS ASSIGNED TO MORE THAN ONE VEHICLE",
    "triple-stacking": "YOU ARE LOOKING AT {n} RECORDED LAYERS ON ONE HUBBARD HILL FILE",
    "name-swapping": "YOU ARE LOOKING AT {n} DOCUMENTS WHERE THE NAME ON THE PAPER DOES NOT MATCH THE LOT",
    "corrections": "YOU ARE LOOKING AT {n} RECORDED CORRECTIONS AND CANCELLATIONS",
    "sn-self-dealing": "YOU ARE LOOKING AT {n} SN SERVICING SELF-DEALING INSTRUMENTS",
    "carolcorp-icm": "YOU ARE LOOKING AT {n} CAROLCORP → ICM ASSIGNMENTS",
    "icm-fblic": "YOU ARE LOOKING AT {n} ICM → FBLIC ASSIGNMENTS",
    "carolcorp-fund1": "YOU ARE LOOKING AT {n} CAROLCORP → PMG FUND 1 ASSIGNMENTS",
    "fblic-releases": "YOU ARE LOOKING AT {n} FBLIC RELEASES",
    "hoinvest400": "YOU ARE LOOKING AT {n} HOINVEST400 TRANSFERS",
    "notary": "YOU ARE LOOKING AT {n} NOTARY DEFECTS ON THE FACE OF THE PAPER",
    "sec-form-d": "YOU ARE LOOKING AT {n} SEC FORM D AND FUND I FILINGS",
    "enterprise": "YOU ARE LOOKING AT {n} ENTERPRISE RECORDS",
    "exhibits": "YOU ARE LOOKING AT {n} DECODED EXHIBITS",
    "active-cases": "YOU ARE LOOKING AT {n} CASES AGAINST THE ENTERPRISE",
    "agency": "YOU ARE LOOKING AT {n} AGENCY FILINGS",
    "prosecution": "YOU ARE LOOKING AT {n} PROSECUTION EXAMPLES",
    "foreclosures": "YOU ARE LOOKING AT {n} SUBSTITUTE-TRUSTEE APPOINTMENTS",
}

FONT_PATHS = [
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
    "/System/Library/Fonts/Supplemental/Arial.ttf",
    "/Library/Fonts/Arial.ttf",
    "/System/Library/Fonts/Helvetica.ttc",
]


def font(size, bold=False):
    paths = FONT_PATHS if not bold else [FONT_PATHS[0], *FONT_PATHS]
    for p in paths:
        fp = Path(p)
        if fp.exists():
            try:
                return ImageFont.truetype(str(fp), size)
            except Exception:
                continue
    return ImageFont.load_default()


def safe_id(s):
    return "".join(ch if ch.isalnum() or ch in "-._" else "-" for ch in s)[:120]


def render_page(src, dest, page_i, max_w, quality=62, force=False):
    dest = Path(dest)
    if not force and dest.exists() and dest.stat().st_size > 2000:
        return str(dest), "skip"
    src = Path(src)
    if not src.exists():
        return str(dest), "missing"
    try:
        doc = pymupdf.open(src)
        i = min(max(page_i, 0), doc.page_count - 1)
        page = doc[i]
        zoom = max_w / float(page.rect.width or 612)
        pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False)
        dest.parent.mkdir(parents=True, exist_ok=True)
        pix.save(str(dest), jpg_quality=quality)
        doc.close()
        return str(dest), "ok"
    except Exception as exc:
        return str(dest), f"err:{exc}"


def render_page_job(job):
    src, dest, page_i, max_w, quality = job
    return render_page(src, dest, page_i, max_w, quality)


def ocr_words(img_path):
    base = Path("/tmp") / f"ocr_{Path(img_path).stem}"
    try:
        subprocess.run(
            ["tesseract", str(img_path), str(base), "tsv"],
            check=True,
            capture_output=True,
        )
    except Exception:
        return []
    tsv = Path(str(base) + ".tsv")
    if not tsv.exists():
        return []
    rows = []
    lines = tsv.read_text(errors="replace").splitlines()
    if len(lines) < 2:
        return []
    header = lines[0].split("\t")
    for line in lines[1:]:
        parts = line.split("\t")
        if len(parts) < 12:
            continue
        rec = dict(zip(header, parts))
        try:
            conf = float(rec.get("conf", "-1"))
        except ValueError:
            conf = -1
        text = (rec.get("text") or "").strip()
        if conf < 30 or not text:
            continue
        rows.append(
            {
                "text": text,
                "left": int(rec["left"]),
                "top": int(rec["top"]),
                "width": int(rec["width"]),
                "height": int(rec["height"]),
            }
        )
    return rows


def union_box(words):
    if not words:
        return None
    x0 = min(w["left"] for w in words)
    y0 = min(w["top"] for w in words)
    x1 = max(w["left"] + w["width"] for w in words)
    y1 = max(w["top"] + w["height"] for w in words)
    pad = 8
    return (x0 - pad, y0 - pad, x1 + pad, y1 + pad)


def find_phrase(words, phrase):
    tokens = [t for t in phrase.upper().split() if t]
    if not tokens:
        return None
    hay = [(w, w["text"].upper().strip(".,;:()[]")) for w in words]
    for i in range(len(hay)):
        ok = True
        grabbed = []
        j = i
        for tok in tokens:
            while j < len(hay) and not hay[j][1]:
                j += 1
            if j >= len(hay):
                ok = False
                break
            if tok not in hay[j][1] and hay[j][1] not in tok:
                ok = False
                break
            grabbed.append(hay[j][0])
            j += 1
        if ok and grabbed:
            return union_box(grabbed)
    return None


def find_any(words, phrases):
    boxes = []
    for p in phrases:
        box = find_phrase(words, p)
        if box:
            boxes.append(box)
    return boxes


def fallback_box(size, y0, y1, x0=0.08, x1=0.92):
    w, h = size
    return (int(w * x0), int(h * y0), int(w * x1), int(h * y1))


def draw_highlights(img, boxes, color=(255, 214, 0, 90), outline=(220, 30, 30, 255)):
    if img.mode != "RGBA":
        img = img.convert("RGBA")
    overlay = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay)
    for box in boxes:
        if not box:
            continue
        d.rectangle(box, fill=color, outline=outline, width=5)
    return Image.alpha_composite(img, overlay)


def draw_arrow_label(img, box, text, side="right"):
    if not box:
        return img
    if img.mode != "RGBA":
        img = img.convert("RGBA")
    d = ImageDraw.Draw(img)
    x0, y0, x1, y1 = box
    midy = (y0 + y1) // 2
    f = font(28, bold=True)
    tw = int(d.textlength(text, font=f)) if hasattr(d, "textlength") else len(text) * 14
    th = 36
    if side == "right":
        ax = x1 + 12
        lx = min(img.width - tw - 28, ax + 40)
        ly = max(12, midy - th // 2)
        d.line([(x1, midy), (lx, ly + th // 2)], fill=(220, 30, 30, 255), width=4)
    else:
        ax = x0 - 12
        lx = max(12, ax - tw - 48)
        ly = max(12, midy - th // 2)
        d.line([(x0, midy), (lx + tw + 16, ly + th // 2)], fill=(220, 30, 30, 255), width=4)
    pad = 8
    d.rectangle([lx - pad, ly - 6, lx + tw + pad, ly + th], fill=(180, 16, 16, 230))
    d.text((lx, ly), text, fill=(255, 255, 255, 255), font=f)
    return img


def save_jpg(img, dest, quality=78):
    dest = Path(dest)
    dest.parent.mkdir(parents=True, exist_ok=True)
    rgb = img.convert("RGB")
    rgb.save(dest, "JPEG", quality=quality, optimize=True)


def annotate(src, dest, page_i, phrases, labels, fallbacks, prefer_fallback=False):
    tmp = Path("/tmp") / f"walk_raw_{Path(dest).stem}.jpg"
    if tmp.exists():
        tmp.unlink()
    render_page(src, tmp, page_i, WALK_MAX_W, quality=80, force=True)
    if not tmp.exists():
        return False
    img = Image.open(tmp).convert("RGBA")
    boxes = []
    if not prefer_fallback:
        words = ocr_words(tmp)
        boxes = find_any(words, phrases) if words else []
        area = img.size[0] * img.size[1]
        boxes = [b for b in boxes if b and (b[2] - b[0]) * (b[3] - b[1]) < area * 0.18]
    if not boxes:
        boxes = [fallback_box(img.size, *fb) for fb in fallbacks]
    img = draw_highlights(img, boxes)
    for box, lab in zip(boxes, labels):
        img = draw_arrow_label(img, box, lab, side="right")
    save_jpg(img, dest)
    return True


def make_sos_card(dest):
    w, h = 1400, 900
    img = Image.new("RGB", (w, h), (10, 12, 14))
    d = ImageDraw.Draw(img)
    d.rectangle([40, 40, w - 40, h - 40], outline=(180, 24, 24), width=4)
    d.text((70, 70), "ARCHIVE STATUS — NOT A SOS SCREENSHOT", font=font(22), fill=(180, 24, 24))
    d.text((70, 130), "TEXAS SECRETARY OF STATE", font=font(44, True), fill=(230, 230, 220))
    d.text((70, 190), "ENTITY FILINGS IN THIS ARCHIVE", font=font(28), fill=(160, 160, 150))
    d.rectangle([70, 260, w - 70, 430], fill=(20, 22, 24), outline=(90, 90, 80), width=2)
    d.text((90, 280), "SEARCHED NAMES", font=font(18), fill=(140, 140, 130))
    d.text((90, 320), "PMG FUND 1", font=font(36, True), fill=(255, 214, 0))
    d.text((90, 370), "PMG FUND I, LLC", font=font(36, True), fill=(255, 214, 0))
    d.rectangle([70, 470, w - 70, 640], fill=(40, 8, 8), outline=(180, 24, 24), width=3)
    d.text((90, 500), "NO FILING IN THIS ARCHIVE", font=font(42, True), fill=(255, 70, 70))
    d.text((90, 560), "files/carolcorp/sos/ is empty. SOS PDFs were not in the backup.", font=font(24), fill=(230, 210, 210))
    d.text((70, 680), "What is on the wall: SEC Form D for PMG Fund I, LLC — $0 sold, 0 investors.", font=font(24), fill=(200, 200, 190))
    d.text((70, 730), "Public search: sos.state.tx.us/corp/sosda/index.shtml", font=font(22), fill=(140, 180, 140))
    save_jpg(img, dest, quality=85)


def callout_for(group, item):
    bits = []
    if item.get("number"):
        bits.append(str(item["number"]))
    if group == "self-dealing":
        bits.append("Carol Ussery both sides")
        bits.append("PMG LLC → PMG Fund 1")
    lab = item.get("label") or ""
    if "Ussery" in lab and "both sides" in lab.lower():
        if "Carol Ussery both sides" not in bits:
            bits.append("Carol Ussery both sides")
    if item.get("grantor") and item.get("grantee"):
        bits.append(f"{item['grantor']} → {item['grantee']}")
    elif item.get("county"):
        bits.append(item["county"])
    return bits[:4]


def pattern_links(groups_by_id):
    links = {
        "double-selling": [
            ["Dallas-202500227453-Fuentes-PMG-to-FNBA-same-day-assignment", "Dallas-202500227485-Fuentes-PMG-to-Fund-1-assignment"],
            ["Dallas-202500093123-Angon-PMG-to-Fund-1-assignment", "Dallas-202500152479-Angon-PMG-to-Advanta-IRA-assignment"],
            ["Denton-2025-27075-Zamora-PMG-to-Fund-1-assignment", "Denton-2026-11460-Zamora-Ussery-Member-to-PMG-Fund-1-assignment"],
            ["Denton-2026-11460-Zamora-Ussery-Member-to-PMG-Fund-1-assignment", "Denton-2026-11461-Zamora-Ussery-Member-to-US-Bank-Trust-assignment"],
        ],
        "triple-stacking": [
            ["Dallas-202400223442-Vallejo-first-PMG-to-Fund-1-assignment", "Dallas-202500047911-Vallejo-second-PMG-to-Fund-1-assignment"],
            ["Dallas-202500047911-Vallejo-second-PMG-to-Fund-1-assignment", "Dallas-202600106645-Vallejo-cancellation-of-first-assignment"],
            ["Dallas-202600106645-Vallejo-cancellation-of-first-assignment", "Dallas-202600109521-Vallejo-correction-of-first-assignment"],
        ],
        "name-swapping": [
            ["Dallas-202500043336-Aguilera-PMG-to-Fund-1-assignment", "Dallas-202600136330-Carcamo-name-on-Aguilera-legal-assignment"],
        ],
    }
    # keep only ids that exist in that group
    out = {}
    for gid, pairs in links.items():
        ids = {it["id"] for it in (groups_by_id.get(gid) or {}).get("items") or []}
        keep = []
        for a, b in pairs:
            if a in ids and b in ids:
                keep.append([a, b])
        if keep:
            out[gid] = keep
    # fallback: connect first two of each named group if ids drifted
    for gid in ("double-selling", "triple-stacking", "name-swapping"):
        if gid in out:
            continue
        items = (groups_by_id.get(gid) or {}).get("items") or []
        if len(items) >= 2:
            out[gid] = [[items[i]["id"], items[i + 1]["id"]] for i in range(len(items) - 1)]
    return out


def build_dump():
    wall = json.loads(WALL.read_text())
    jobs = []
    manifest_groups = []
    for g in wall.get("groups") or []:
        gid = g["id"]
        if gid in SKIP_GROUPS:
            continue
        items_out = []
        page_i = 1 if gid in SIGN_GROUPS else 0
        for it in g.get("items") or []:
            href = it.get("href") or ""
            if not href.lower().endswith(".pdf"):
                continue
            src = ROOT / href
            iid = safe_id(it.get("id") or Path(href).stem)
            dest = IMG_DUMP / gid / f"{iid}.jpg"
            jobs.append((str(src), str(dest), page_i, DUMP_MAX_W, 62))
            items_out.append(
                {
                    "id": it.get("id") or iid,
                    "thumb": f"img/dump/{gid}/{iid}.jpg",
                    "href": href,
                    "label": it.get("label") or "",
                    "number": it.get("number") or "",
                    "county": it.get("county") or "",
                    "legal": it.get("legal") or "",
                    "grantor": it.get("grantor") or "",
                    "grantee": it.get("grantee") or "",
                    "callout": callout_for(gid, it),
                    "page": page_i + 1,
                }
            )
        n = len(items_out)
        if not n:
            continue
        counter = COUNTERS.get(gid, "YOU ARE LOOKING AT {n} DOCUMENTS FROM THIS SHELF").format(n=n)
        manifest_groups.append(
            {
                "id": gid,
                "title": g.get("title") or gid,
                "lede": g.get("lede") or "",
                "count": n,
                "counter": counter,
                "hub": "CAROL USSERY" if gid == "self-dealing" else "",
                "items": items_out,
            }
        )
    print(f"dump jobs {len(jobs)} groups {len(manifest_groups)}", flush=True)
    ok = skip = miss = err = 0
    with ProcessPoolExecutor(max_workers=4) as ex:
        futs = [ex.submit(render_page_job, job) for job in jobs]
        for i, fut in enumerate(as_completed(futs), 1):
            _, status = fut.result()
            if status == "ok":
                ok += 1
            elif status == "skip":
                skip += 1
            elif status == "missing":
                miss += 1
            else:
                err += 1
                print(" ", status, flush=True)
            if i % 40 == 0 or i == len(futs):
                print(f"  {i}/{len(futs)} ok={ok} skip={skip} miss={miss} err={err}", flush=True)
    by_id = {g["id"]: g for g in manifest_groups}
    links = pattern_links(by_id)
    for g in manifest_groups:
        g["links"] = links.get(g["id"], [])
    payload = {"groups": manifest_groups, "skip": sorted(SKIP_GROUPS)}
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(payload, indent=2))
    print("wrote", OUT_JSON, "bytes", OUT_JSON.stat().st_size, flush=True)
    return payload


def build_walk():
    IMG_WALK.mkdir(parents=True, exist_ok=True)
    asg = FILES / "carolcorp/assignments/Dallas-202400223442-PMG-LLC-to-PMG-Fund-1-self-dealing-assignment.pdf"
    dot = FILES / "carolcorp/county/Dallas/202400221020_DEED_OF_TRUST.pdf"
    formd = FILES / "carolcorp/sec/2023-05-08_SEC_PMG_Fund_I_Form_D.pdf"
    corr = FILES / "carolcorp/corrections/Dallas-202600109521-PMG-correction-agreement.pdf"
    fnba = FILES / "carolcorp/double-selling/Dallas-202500227453-Fuentes-PMG-to-FNBA-same-day-assignment.pdf"
    fund1 = FILES / "carolcorp/double-selling/Dallas-202500227485-Fuentes-PMG-to-Fund-1-assignment.pdf"
    fmap = FILES / "carolcorp/players/CarolCorp-crime-ring-map.pdf"
    fc = FILES / "carolcorp/county/Denton/2026-46001_APPOINTMENT_OF_TRUSTEE_SUBSTITUTE_TRUSTEE.pdf"

    jobs = [
        (
            dot,
            IMG_WALK / "01-purchase-dot.jpg",
            0,
            ["JOSE LUIS VALLEJO", "YOLANI CHAVER ZAVALA", "PRIVATE MORTGAGE GROUP", "Borrower", "Lender"],
            ["FAMILY NAME", "PMG LLC — LENDER"],
            [(0.548, 0.598, 0.08, 0.92), (0.655, 0.712, 0.08, 0.92)],
            True,
        ),
        (
            asg,
            IMG_WALK / "02-selfdeal-face.jpg",
            0,
            ["PMG FUND 1", "VALLEJO", "ZAVALA", "ASSIGNMENT OF DEED"],
            ["RECEIVES IT", "FAMILY", "FAMILY", "THE PAPER"],
            [(0.34, 0.44), (0.46, 0.56)],
        ),
        (
            asg,
            IMG_WALK / "02-selfdeal-sign.jpg",
            1,
            ["Carol Ussery", "CAROL USSERY", "Managing Member"],
            ["SIGNS FOR PMG LLC", "MANAGING MEMBER", "MANAGING MEMBER"],
            [(0.20, 0.30), (0.33, 0.42)],
        ),
        (
            formd,
            IMG_WALK / "03-formd-cover.jpg",
            0,
            ["Amount sold $0", "0 investors", "PMG FUND I"],
            ["$0 SOLD", "0 INVESTORS", "THE ISSUER"],
            [(0.46, 0.62)],
        ),
        (
            formd,
            IMG_WALK / "03-formd-sold.jpg",
            3,
            ["Total Amount Sold", "$0 USD", "Total Remaining"],
            ["AMOUNT SOLD", "$0", "NOTHING SOLD"],
            [(0.40, 0.62)],
        ),
        (
            corr,
            IMG_WALK / "04-correction.jpg",
            0,
            ["CORRECTIVE ASSIGNMENT", "PMG FUND 1", "VALLEJO", "Carol L. Ussery", "USSERY"],
            ["CORRECTION", "PMG FUND 1", "CAROL USSERY SIGNS"],
            [
                (0.328, 0.378, 0.10, 0.90),
                (0.395, 0.490, 0.08, 0.92),
                (0.690, 0.812, 0.08, 0.58),
            ],
            True,
        ),
        (
            fnba,
            IMG_WALK / "05-fuentes-fnba.jpg",
            0,
            ["FIRST NATIONAL BANK", "FUENTES", "ASSIGNMENT OF DEED"],
            ["DIFFERENT GRANTEE", "SAME FAMILY", "SAME DAY"],
            [(0.34, 0.44), (0.46, 0.56)],
        ),
        (
            fund1,
            IMG_WALK / "05-fuentes-fund1.jpg",
            0,
            ["PMG FUND 1", "FUENTES", "ASSIGNMENT OF DEED"],
            ["PMG FUND 1", "SAME FAMILY", "SAME DAY"],
            [(0.34, 0.44), (0.46, 0.56)],
        ),
        (
            asg,
            IMG_WALK / "06-chain.jpg",
            0,
            ["PMG FUND 1", "VALLEJO", "ASSIGNMENT OF DEED"],
            ["SELF-DEAL CHAIN", "FAMILY", "THE PAPER"],
            [(0.34, 0.44), (0.46, 0.56)],
        ),
        (
            fc,
            IMG_WALK / "06-foreclosure.jpg",
            1,
            ["APPOINTMENT OF SUBSTITUTE TRUSTEE", "AVONDALE", "Auction.com"],
            ["THEY TRY ANYWAY", "THE HOUSE"],
            [(0.108, 0.188, 0.14, 0.86), (0.608, 0.648, 0.08, 0.92)],
            True,
        ),
        (
            fc,
            IMG_WALK / "06-foreclosure-sign.jpg",
            2,
            ["SN Servicing", "U.S. Bank Trust"],
            ["SN SERVICING SIGNS"],
            [(0.155, 0.285, 0.46, 0.92)],
            True,
        ),
        (
            fmap,
            IMG_WALK / "07-enterprise.jpg",
            0,
            ["THE ENTERPRISE", "1,727", "Three Counties"],
            ["THE MAP", "1,727 INSTRUMENTS", "THREE COUNTIES"],
            [(0.02, 0.14)],
        ),
    ]
    for job in jobs:
        src, dest, page_i, phrases, labels, fbs = job[:6]
        prefer = job[6] if len(job) > 6 else False
        print("walk", dest.name, flush=True)
        if not Path(src).exists():
            print("  missing", src, flush=True)
            continue
        annotate(str(src), dest, page_i, phrases, labels, fbs, prefer_fallback=prefer)
    make_sos_card(IMG_WALK / "03-sos-archive.jpg")
    print("walk stills", list(p.name for p in sorted(IMG_WALK.glob("*.jpg"))), flush=True)


def main():
    print("ROOT", ROOT, flush=True)
    args = set(sys.argv[1:])
    if "--walk" in args:
        build_walk()
    elif "--dump" in args:
        build_dump()
    else:
        build_dump()
        build_walk()
    print("done", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
