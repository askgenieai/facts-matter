#!/usr/bin/env python3
"""Copy public-record PDFs from SYKES_ARSENAL_BACKUP into files/. Read-only on the backup."""
from __future__ import annotations

import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

SRC = Path("/Users/brad/Desktop/SYKES_ARSENAL_BACKUP")
DST = Path(__file__).resolve().parents[1] / "files"
MAX_BYTES = 99_000_000  # GitHub hard cap is 100 MB
SKIP_NAME = re.compile(
    r"(master_letter|demand_letter|settlement_terms|what_happens_next|what_this_costs_you|letter_to_all|homeowner_target|homeowner_notifications)",
    re.I,
)

copied = 0
skipped = []


def land(src: Path, dest: Path) -> None:
    global copied
    if not src.is_file():
        skipped.append(("missing", str(src)))
        return
    if SKIP_NAME.search(src.name):
        skipped.append(("rule408", src.name))
        return
    size = src.stat().st_size
    if size > MAX_BYTES:
        skipped.append(("too-big", f"{src.name} {size}"))
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    env = os.environ.copy()
    env["COPYFILE_DISABLE"] = "1"
    subprocess.check_call(["cp", "-X", str(src), str(dest)], env=env)
    os.chmod(dest, 0o644)
    subprocess.call(["xattr", "-c", str(dest)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    copied += 1


def clear_label(name: str) -> str:
    stem = Path(name).stem
    stem = re.sub(r"^SELFDEALING_", "", stem)
    stem = re.sub(r"^CORRECTION_", "", stem)
    stem = stem.replace("_", "-")
    return stem + Path(name).suffix.lower()


def pmg_label(county: str, number: str) -> str:
    return f"{county}-{number}-PMG-LLC-to-PMG-Fund-1-self-dealing-assignment.pdf"


def main() -> int:
    if not SRC.is_dir():
        print("Backup missing:", SRC, file=sys.stderr)
        return 1

    defects = SRC / "09_DEFECTS_AND_CRIMES"
    county = SRC / "11_COUNTY_INSTRUMENTS"

    # 35 self-deals + Denton 2026-77650 (36th)
    both = defects / "01_CAROL_USSERY_SIGNS_BOTH_SIDES"
    for p in sorted(both.glob("SELFDEALING_*.pdf")):
        m = re.match(r"SELFDEALING_(Dallas|Denton)_(.+)_PMG\.pdf$", p.name)
        if not m:
            land(p, DST / "carolcorp" / "assignments" / clear_label(p.name))
            continue
        land(p, DST / "carolcorp" / "assignments" / pmg_label(m.group(1), m.group(2)))
    land(
        county / "Denton" / "2026-77650_ASSIGNMENT_OF_LIEN.pdf",
        DST / "carolcorp" / "assignments" / pmg_label("Denton", "2026-77650"),
    )

    # Pattern extras (competing / cancellation faces)
    extras = [
        (county / "Denton" / "2026-11460_ASSIGNMENT_OF_LIEN.pdf", "double-selling", "Denton-2026-11460-Zamora-Ussery-Member-to-PMG-Fund-1-assignment.pdf"),
        (county / "Denton" / "2026-11461_ASSIGNMENT_OF_LIEN.pdf", "double-selling", "Denton-2026-11461-Zamora-Ussery-Member-to-US-Bank-Trust-assignment.pdf"),
        (county / "Dallas" / "202500152479_ASSIGNMENT_OF_LIEN.pdf", "double-selling", "Dallas-202500152479-Angon-PMG-to-Advanta-IRA-assignment.pdf"),
        (county / "Dallas" / "202500227453_ASSIGNMENT_OF_LIEN.pdf", "double-selling", "Dallas-202500227453-Fuentes-PMG-to-FNBA-same-day-assignment.pdf"),
        (county / "Dallas" / "202600106645_CANCELLATION.pdf", "triple-stacking", "Dallas-202600106645-Vallejo-cancellation-of-first-assignment.pdf"),
    ]
    for src, folder, name in extras:
        land(src, DST / "carolcorp" / folder / name)

    # Copies of the self-deals that belong on the pattern doors (git-deduped by hash)
    pattern_self = [
        ("Denton-2025-27075-PMG-LLC-to-PMG-Fund-1-self-dealing-assignment.pdf", "double-selling", "Denton-2025-27075-Zamora-PMG-to-Fund-1-assignment.pdf"),
        ("Dallas-202500093123-PMG-LLC-to-PMG-Fund-1-self-dealing-assignment.pdf", "double-selling", "Dallas-202500093123-Angon-PMG-to-Fund-1-assignment.pdf"),
        ("Dallas-202500227485-PMG-LLC-to-PMG-Fund-1-self-dealing-assignment.pdf", "double-selling", "Dallas-202500227485-Fuentes-PMG-to-Fund-1-assignment.pdf"),
        ("Dallas-202400223442-PMG-LLC-to-PMG-Fund-1-self-dealing-assignment.pdf", "triple-stacking", "Dallas-202400223442-Vallejo-first-PMG-to-Fund-1-assignment.pdf"),
        ("Dallas-202500047911-PMG-LLC-to-PMG-Fund-1-self-dealing-assignment.pdf", "triple-stacking", "Dallas-202500047911-Vallejo-second-PMG-to-Fund-1-assignment.pdf"),
        ("Dallas-202600109521-PMG-LLC-to-PMG-Fund-1-self-dealing-assignment.pdf", "triple-stacking", "Dallas-202600109521-Vallejo-correction-of-first-assignment.pdf"),
        ("Dallas-202500043336-PMG-LLC-to-PMG-Fund-1-self-dealing-assignment.pdf", "name-swapping", "Dallas-202500043336-Aguilera-PMG-to-Fund-1-assignment.pdf"),
        ("Dallas-202600136330-PMG-LLC-to-PMG-Fund-1-self-dealing-assignment.pdf", "name-swapping", "Dallas-202600136330-Carcamo-name-on-Aguilera-legal-assignment.pdf"),
    ]
    for src_name, folder, dest_name in pattern_self:
        src = DST / "carolcorp" / "assignments" / src_name
        if src.is_file():
            land(src, DST / "carolcorp" / folder / dest_name)

    for p in sorted((defects / "02_SN_SERVICING_SELF_DEALING").glob("*.pdf")):
        m = re.match(r"SELFDEALING_(Dallas|Denton|Collin)_(.+)_SN\.pdf$", p.name)
        if m:
            name = f"{m.group(1)}-{m.group(2)}-SN-Servicing-self-dealing-assignment.pdf"
        else:
            name = clear_label(p.name)
        land(p, DST / "carolcorp" / "sn-self-dealing" / name)

    for folder in ("03_NOTARY_FRAUD_WRONG_COUNTY", "04_BLANK_NOTARY_BLOCKS_RECORDED_AS_REAL"):
        for p in sorted((defects / folder).glob("*.pdf")):
            land(p, DST / "carolcorp" / "notary" / clear_label(p.name))

    for p in sorted((defects / "05_IDENTITY_FRAUD_TITLE_SWITCHING").glob("*.pdf")):
        land(p, DST / "carolcorp" / "name-swapping" / clear_label(p.name))

    for folder in ("06_PREDATORY_LOAN_MODIFICATION_TRAP", "07_LENDER_AND_BUYER_SAME_ENTITY", "09_DEFECTIVE_LIEN_RELEASE"):
        for p in sorted((defects / folder).glob("*.pdf")):
            land(p, DST / "carolcorp" / "court" / clear_label(p.name))

    for p in sorted((defects / "08_CORRECTION_AGREEMENTS_EXPOSED").glob("*.pdf")):
        m = re.match(r"CORRECTION_(Dallas|Denton|Collin)_(.+)_(HSTX|CarolCorp|PMG)\.pdf$", p.name)
        if m:
            name = f"{m.group(1)}-{m.group(2)}-{m.group(3)}-correction-agreement.pdf"
        else:
            name = clear_label(p.name)
        land(p, DST / "carolcorp" / "corrections" / name)

    for p in sorted((SRC / "12_SEC_FILINGS").glob("*.pdf")):
        land(p, DST / "carolcorp" / "sec" / p.name)

    land(SRC / "04_THE_SCHEME.pdf", DST / "carolcorp" / "scheme" / "CarolCorp-scheme-map.pdf")
    land(SRC / "CRIME_RING_MAP (4).pdf", DST / "carolcorp" / "players" / "CarolCorp-crime-ring-map.pdf")
    land(
        SRC / "06_EXHIBITS" / "CarolCorp_Pipeline_Data_Sheet.xlsx",
        DST / "carolcorp" / "scheme" / "CarolCorp-pipeline-data-sheet.xlsx",
    )

    exhibit_map = {
        "01_6G_Mike_Shasteen_Messages_55pg.pdf": "carolcorp/players/Mike-Shasteen-messages.pdf",
        "02_CarolCorp_Wet_Ink_Note_Trace_FULL.pdf": "carolcorp/court/CarolCorp-wet-ink-note-trace.pdf",
        "03_CarolCorp_CrimeLabeled_Exhibits.pdf": "carolcorp/court/CarolCorp-crime-labeled-exhibits.pdf",
        "04_6F_SN_Payments_Forensic_Decode_12pg.pdf": "carolcorp/court/SN-payments-forensic-decode.pdf",
        "05_6B_Wire_Fraud_Section_19pg.pdf": "carolcorp/court/CarolCorp-wire-fraud-section.pdf",
        "06_6A_Origination_34pg.pdf": "carolcorp/court/CarolCorp-origination.pdf",
        "07_Combined_Title_Chain_and_Lien_Fraud.pdf": "carolcorp/court/Title-chain-and-lien-fraud.pdf",
        "08_Combined_Scheme_Switch_Sworn_Record.pdf": "carolcorp/scheme/Scheme-switch-sworn-record.pdf",
        "09_Combined_Paid_In_Full_Lien_Still_On_House.pdf": "carolcorp/court/Paid-in-full-lien-still-on-house.pdf",
        "12_COVER_Ghost_Stamps_What_The_FBI_Will_Find.pdf": "uwm/ghost-stamps/Ghost-stamps-cover.pdf",
        "13_39_Times_They_Tried_to_Fix_Their_Own_Paperwork.pdf": "carolcorp/corrections/39-times-they-tried-to-fix-their-own-paperwork.pdf",
        "14_HEADLINES_They_Thought_Nobody_Would_Find_Out.pdf": "press/Headlines-they-thought-nobody-would-find-out.pdf",
        "15_1A_Title_Chain_Defects_TOP1_1pg.pdf": "carolcorp/court/Title-chain-defects-one-page.pdf",
        "15_What_They_Did_vs_What_Others_Went_To_Prison_For.pdf": "press/What-they-did-vs-what-others-went-to-prison-for.pdf",
        "16_FAILURE_OF_CONSIDERATION_71pg.pdf": "carolcorp/court/Failure-of-consideration.pdf",
        "9M_Shastain_Texts_14pg.pdf": "carolcorp/players/Shasteen-texts.pdf",
        "CAROLCORP_Enterprise_Intelligence_Dossier.pdf": "carolcorp/players/CarolCorp-enterprise-dossier.pdf",
    }
    for src_name, rel in exhibit_map.items():
        land(SRC / "06_EXHIBITS" / src_name, DST.joinpath(*rel.split("/")))

    for p in sorted((SRC / "08_AGENCY_COMPLAINTS").glob("*.pdf")):
        land(p, DST / "press" / p.name.replace("_", "-"))
    for p in sorted((SRC / "07_PROSECUTION_EXAMPLES").glob("*.pdf")):
        land(p, DST / "press" / p.name)
    for p in sorted((SRC / "13_ACTIVE_CASES_AGAINST_ENTERPRISE").glob("*.pdf")):
        land(p, DST / "carolcorp" / "court" / p.name)

    land(
        SRC / "2026-11-24_Court_CarolCorp_Damages_Petition copy.pdf",
        DST / "lawsuits" / "adversary-carolcorp" / "Sykes-v-CarolCorp-damages-petition.pdf",
    )

    uwm_map = {
        "2026-11-06_Brad_RICO_lawsuit.pdf": "lawsuits/ndtx-03913/Sykes-v-UWM-NDTX-3-26-cv-03913-S-complaint.pdf",
        "Served_and_Ran_v2.pdf": "lawsuits/ndtx-03913/Served-and-ran.pdf",
        "2E_Ghost_Stamp_Decode_5pg.pdf": "uwm/ghost-stamps/Ghost-stamp-decode.pdf",
        "2F_Stolen_Payment_Full_56pg.pdf": "uwm/payment-theft/Stolen-payment.pdf",
        "2G_Payment_Trace_Book_69pg.pdf": "uwm/payment-theft/Payment-trace-book.pdf",
        "2H_Escrow_Fraud_Exhibit_27pg.pdf": "uwm/escrow/Escrow-fraud-exhibit.pdf",
        "2I_Wet_Ink_Note_Trace_22pg.pdf": "uwm/ghost-stamps/Wet-ink-note-trace.pdf",
        "2J_MERS_Transfer_Chain_4pg.pdf": "uwm/securitization/MERS-transfer-chain.pdf",
        "3H_Dead_Trust_Billing_Statements_25pg.pdf": "uwm/manufactured-defaults/Dead-trust-billing-statements.pdf",
        "4D_Pool836_Letter_Markup_56pg.pdf": "uwm/securitization/Pool-836-letter-markup.pdf",
        "4L_Batch_Crimes_10pg.pdf": "uwm/securitization/Batch-crimes.pdf",
        "7G_WW_Codes_1pg.pdf": "uwm/securitization/WW-investor-codes.pdf",
        "EX33_3_2014_SEMT2013-3_Cenlar_WW8_WIN2014-1.pdf": "uwm/securitization/EX33-3-SEMT2013-3-Cenlar-WW8.pdf",
        "Failure_of_Consideration_SEC_Trust_Pages_11-16.pdf": "uwm/securitization/Failure-of-consideration-SEC-trust-pages.pdf",
        "Million_Dollar_Exhibit.pdf": "uwm/ghost-stamps/Million-dollar-exhibit.pdf",
        "1C_UWM_Second_Lien_3pg.pdf": "rocket/closing/UWM-second-lien.pdf",
        "1A_Title_Chain_Defects_TOP1_1pg.pdf": "carolcorp/court/Title-chain-defects-TOP1.pdf",
        "1B_CarolCorp_Prior_Lien_3pg.pdf": "carolcorp/court/CarolCorp-prior-lien.pdf",
        "1F_Note_Is_the_Product_3pg.pdf": "carolcorp/court/Note-is-the-product.pdf",
        "1G_Previous_Owners_Three_Roles_1pg.pdf": "carolcorp/court/Previous-owners-three-roles.pdf",
        "1V_Argument_Index_3pg.pdf": "lawsuits/ndtx-03913/Argument-index.pdf",
        "1W_Narrative_Bridge_3pg.pdf": "lawsuits/ndtx-03913/Narrative-bridge.pdf",
        "4B_Complaint_Recite_13pg.pdf": "lawsuits/ndtx-03913/Complaint-recite.pdf",
        "05_Agency_Complaints_Filed.pdf": "press/Agency-complaints-filed.pdf",
        "4M_DOJ_Whistleblower_Receipt_1pg.pdf": "press/DOJ-whistleblower-receipt.pdf",
        "Complaint Submitted - Internet Crime Complaint Center (IC3).pdf": "press/IC3-complaint-submitted.pdf",
        "Submission complete.pdf": "press/Agency-submission-complete.pdf",
        "HUD_OIG_Confirmation_10312026.png": "press/HUD-OIG-confirmation-2026-10-31.png",
    }
    for src_name, rel in uwm_map.items():
        land(SRC / "05_UWM" / src_name, DST.joinpath(*rel.split("/")))

    print(f"Copied {copied} files into {DST}")
    print(f"Skipped {len(skipped)}")
    for reason, name in skipped:
        print(f"  {reason}: {name}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
