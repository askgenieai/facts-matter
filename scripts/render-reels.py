#!/usr/bin/env python3
"""Rasterize selected exhibit pages into img/reel/ for the looping projector."""
from __future__ import annotations

import json
from pathlib import Path

import pymupdf as fitz

ROOT = Path(__file__).resolve().parents[1]
FILES = ROOT / "files"
OUT = ROOT / "img" / "reel"
MAX_EDGE = 1800
MATRIX = fitz.Matrix(2.0, 2.0)
JPEG_QUALITY = 84

# page is 1-based
CAROLCORP = [
    ("carolcorp/scheme/CarolCorp-scheme-map.pdf", 1, "01-scheme.jpg"),
    ("carolcorp/players/CarolCorp-crime-ring-map.pdf", 1, "02-enterprise.jpg"),
    ("carolcorp/scheme/Scheme-switch-sworn-record.pdf", 1, "03-switch.jpg"),
    (
        "carolcorp/assignments/Dallas-202400198093-PMG-LLC-to-PMG-Fund-1-self-dealing-assignment.pdf",
        1,
        "04-assignment-face.jpg",
    ),
    (
        "carolcorp/assignments/Dallas-202400198093-PMG-LLC-to-PMG-Fund-1-self-dealing-assignment.pdf",
        2,
        "05-assignment-signature.jpg",
    ),
    ("carolcorp/icm/Dallas-202100086404-CarolCorp-to-ICM-assignment.pdf", 1, "06-icm-chain.jpg"),
    ("carolcorp/court/Title-chain-defects-TOP1.pdf", 1, "07-wrong-account.jpg"),
    ("carolcorp/court/Title-chain-defects-one-page.pdf", 1, "08-unreleased-lien.jpg"),
    ("carolcorp/sec/2023-05-08_SEC_PMG_Fund_I_Form_D.pdf", 2, "09-form-d-face.jpg"),
    ("carolcorp/sec/2023-05-08_SEC_PMG_Fund_I_Form_D.pdf", 4, "10-form-d-zero-sold.jpg"),
    ("carolcorp/sec/2023-05-18_PMG_Fund_I_Webinar_Deck.pdf", 2, "11-fund-i-pitch.jpg"),
]

UWM = [
    ("uwm/payment-theft/Stolen-payment.pdf", 1, "01-stolen-cover.jpg"),
    ("uwm/money/01a_Stolen_Payment_Part1.pdf", 1, "02-stole-the-house.jpg"),
    ("uwm/money/11_Money_Trace.pdf", 1, "03-money-trace.jpg"),
    ("uwm/money/11_Money_Trace.pdf", 2, "04-ww7-hardcoded.jpg"),
    ("uwm/money/17_Four_Forged_Notes.pdf", 5, "05-four-forged-notes.jpg"),
    ("uwm/money/07_Endorsement_Fraud.pdf", 1, "06-endorsement-fraud.jpg"),
    ("uwm/ghost-stamps/Ghost-stamps-cover.pdf", 1, "07-ghost-stamps.jpg"),
    ("uwm/money/04a_Manufactured_Default_Part1.pdf", 1, "08-manufactured-default.jpg"),
    ("uwm/ghost-stamps/Million-dollar-exhibit.pdf", 1, "09-million-dollar.jpg"),
    ("uwm/money/12_MERS_Transfer_Chain.pdf", 1, "10-mers-chain.jpg"),
    ("uwm/money/03_Escrow_Fraud.pdf", 1, "11-escrow-fraud.jpg"),
    (
        "uwm/mccarthy-holthus/InRe_Allen_06-60121_Doc116_2007-06-18_Sanctions_75000.pdf",
        1,
        "12-mccarthy-sanctions.jpg",
    ),
    (
        "uwm/manufactured-defaults/Dead-trust-billing-statements.pdf",
        1,
        "13-five-lockboxes.jpg",
    ),
]


def render(rel: str, page: int, dest: Path) -> tuple[int, int]:
    src = FILES / rel
    if not src.exists():
        raise FileNotFoundError(src)
    doc = fitz.open(src)
    page_obj = doc[page - 1]
    zoom = MATRIX.a
    pix = page_obj.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False)
    if max(pix.width, pix.height) > MAX_EDGE:
        zoom *= MAX_EDGE / max(pix.width, pix.height)
        pix = page_obj.get_pixmap(matrix=fitz.Matrix(zoom, zoom), alpha=False)
    doc.close()
    dest.parent.mkdir(parents=True, exist_ok=True)
    pix.save(str(dest), jpg_quality=JPEG_QUALITY)
    return pix.width, pix.height


def main() -> None:
    sizes = {"carolcorp": {}, "uwm": {}}
    for rel, page, name in CAROLCORP:
        dest = OUT / "carolcorp" / name
        w, h = render(rel, page, dest)
        sizes["carolcorp"][name] = {"w": w, "h": h, "kb": round(dest.stat().st_size / 1024)}
        print(f"carolcorp/{name:28} {w}x{h}  {sizes['carolcorp'][name]['kb']}KB")
    for rel, page, name in UWM:
        dest = OUT / "uwm" / name
        w, h = render(rel, page, dest)
        sizes["uwm"][name] = {"w": w, "h": h, "kb": round(dest.stat().st_size / 1024)}
        print(f"uwm/{name:28} {w}x{h}  {sizes['uwm'][name]['kb']}KB")
    (OUT / "sizes.json").write_text(json.dumps(sizes, indent=2) + "\n")
    print("wrote", OUT / "sizes.json")


if __name__ == "__main__":
    main()
