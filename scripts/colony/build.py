#!/usr/bin/env python3
"""The Builder — five-step intake. Never writes wall.json.

A document reaches quarantine only after source, clerk-flag, and pattern
match. Promotion to the public wall is always a human drop into files/
plus npm run rebuild.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import (
    PUBLIC_PATH,
    SCREENSHOT_EXT,
    WAR_ROOM_COLONY,
    entity_in,
    iso,
    is_rule_408,
    load_json,
    load_private_leads,
    load_public,
    property_match,
    save_json,
    staging_paths,
    write_admin_desk,
)

REJECT = {
    "screenshot": "Screenshots are rejected. Clerk-stamped PDF or verified court filing only.",
    "rule_408": "Rule 408 documents never go on the wall.",
    "secondhand": "Secondhand paper is rejected. No 'someone told me' files.",
    "unrecorded": "Unrecorded paperwork is rejected.",
    "missing_ids": "Need a county clerk instrument number or a court case number and docket.",
    "not_pdf": "Upload a PDF of the stamped original.",
}


def load_staging() -> tuple[list, Path | None]:
    for p in staging_paths():
        if p.exists():
            data = load_json(p, {"items": []})
            return list(data.get("items") or []), p
    return [], staging_paths()[0]


def save_staging(items: list, path: Path | None) -> None:
    dest = path or (WAR_ROOM_COLONY / "private-staging.json")
    try:
        dest.parent.mkdir(parents=True, exist_ok=True)
        save_json(dest, {"updated": iso(), "items": items})
    except OSError:
        local = staging_paths()[-1]
        local.parent.mkdir(parents=True, exist_ok=True)
        save_json(local, {"updated": iso(), "items": items})


def looks_screenshot(item: dict) -> bool:
    name = str(item.get("filename") or item.get("name") or "").lower()
    claimed = str(item.get("claimed_type") or "").lower()
    ext = Path(name).suffix.lower()
    if ext in SCREENSHOT_EXT:
        return True
    return "screenshot" in name or "screenshot" in claimed or claimed in {"image", "photo", "img"}


def has_source_ids(item: dict) -> bool:
    instrument = str(item.get("instrument") or item.get("instrument_number") or "").strip()
    county = str(item.get("county") or "").strip()
    case_no = str(item.get("case_number") or "").strip()
    court = str(item.get("court") or "").strip()
    docket = str(item.get("docket") or "").strip()
    recorded = bool(instrument and county)
    filed = bool(case_no and (court or docket))
    return recorded or filed


def pattern_hit(item: dict) -> str:
    blob = " ".join(
        str(item.get(k) or "")
        for k in ("filename", "entity", "notes", "address", "county", "claimed_type", "submitter")
    )
    ent = entity_in(blob)
    if ent:
        return ent
    return property_match(blob)


def verify_one(item: dict) -> dict:
    row = dict(item)
    row.setdefault("id", row.get("filename") or iso())
    row.setdefault("submitted_at", iso())
    row["checked_at"] = iso()
    row["needs_clerk_check"] = True
    blob = " ".join(str(row.get(k) or "") for k in ("filename", "claimed_type", "notes", "label"))

    if is_rule_408(blob):
        row["status"] = "rejected"
        row["reject_reason"] = "rule_408"
        row["reject_detail"] = REJECT["rule_408"]
        return row
    if looks_screenshot(row):
        row["status"] = "rejected"
        row["reject_reason"] = "screenshot"
        row["reject_detail"] = REJECT["screenshot"]
        return row
    claimed = str(row.get("claimed_type") or "").lower()
    if any(w in claimed for w in ("unrecorded", "email", "text message", "hearsay", "someone told")):
        row["status"] = "rejected"
        row["reject_reason"] = "secondhand" if "unrecorded" not in claimed else "unrecorded"
        row["reject_detail"] = REJECT[row["reject_reason"]]
        return row
    name = str(row.get("filename") or "")
    if name and Path(name).suffix.lower() not in {"", ".pdf"}:
        row["status"] = "rejected"
        row["reject_reason"] = "not_pdf"
        row["reject_detail"] = REJECT["not_pdf"]
        return row
    if not has_source_ids(row):
        row["status"] = "rejected"
        row["reject_reason"] = "missing_ids"
        row["reject_detail"] = REJECT["missing_ids"]
        return row

    # Step 2 — clerk index. This scanner cannot log into Tyler/Aumentum.
    # Brad (or a keyed clerk adapter) sets clerk_index_checked=true after a live lookup.
    if row.get("clerk_index_checked") is True and row.get("clerk_index_match") is False:
        row["status"] = "rejected"
        row["reject_reason"] = "clerk_index_mismatch"
        row["reject_detail"] = "Instrument number did not match the county clerk public index."
        return row
    if row.get("clerk_index_checked") is not True:
        row["verification_method"] = "pending clerk index check"
        row["needs_clerk_check"] = True
    else:
        row["verification_method"] = "clerk index confirmed"
        row["needs_clerk_check"] = False

    hit = pattern_hit(row)
    row["pattern_match"] = hit
    if not hit:
        row["status"] = "holding"
        row["reject_reason"] = ""
        row["reject_detail"] = "No known entity or known property. Holding for manual review. Not on the wall."
        return row

    row["status"] = "quarantine"
    row["analysis"] = {
        "type": row.get("claimed_type") or "recorded instrument",
        "entity": hit,
        "property": row.get("address") or "",
        "county": row.get("county") or "",
        "instrument": row.get("instrument") or "",
        "case_number": row.get("case_number") or "",
    }
    row["audit"] = {
        "source": row.get("county") or row.get("court") or "",
        "date_pulled": row.get("date_pulled") or row.get("submitted_at"),
        "submitter": row.get("submitter") or "",
        "date_verified": iso() if row.get("clerk_index_checked") is True else "",
        "verification_method": row.get("verification_method"),
    }
    # Never auto-promote. Even a clean quarantine item stays off wall.json.
    if row.get("admin_promote") is True and row.get("clerk_index_checked") is True:
        row["status"] = "ready_for_files_drop"
        row["promote_note"] = "Passed five steps. Drop the PDF into files/ and run npm run rebuild. Builder will not write wall.json."
    return row


def tally(items: list) -> dict:
    counts = {"submitted": len(items), "verified": 0, "rejected": 0, "holding": 0, "promoted": 0, "quarantine": 0}
    reasons: dict[str, int] = {}
    for row in items:
        status = row.get("status") or "submitted"
        if status in counts:
            counts[status] += 1
        if status == "ready_for_files_drop":
            counts["verified"] += 1
        if status == "rejected":
            why = row.get("reject_reason") or "other"
            reasons[why] = reasons.get(why, 0) + 1
    counts["reasons"] = reasons
    return counts


def main() -> int:
    items, path = load_staging()
    checked = [verify_one(row) for row in items]
    if items:
        save_staging(checked, path)
    counts = tally(checked)
    public = load_public()
    builder = public.get("builder") or {}
    builder.update(
        {
            "submitted": counts["submitted"],
            "verified": counts["verified"],
            "rejected": counts["rejected"],
            "holding": counts["holding"],
            "promoted": counts["promoted"],
            "quarantine": counts["quarantine"],
            "reasons": counts["reasons"],
        }
    )
    public["builder"] = builder
    public["updated"] = iso()
    save_json(PUBLIC_PATH, public)
    write_admin_desk(public, load_private_leads(), checked)
    print(
        "builder submitted={submitted} quarantine={quarantine} holding={holding} "
        "rejected={rejected} verified={verified}".format(**counts)
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
