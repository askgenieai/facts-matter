"""Motion-response drafts. Analyst cites packed instruments. Brad reviews. No eFile."""
from __future__ import annotations

import os
import sys
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parents[1]
ROOT = SCRIPTS.parents[1]
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

from common import iso, load_colony_env, load_json  # noqa: E402
from crew.bus import (  # noqa: E402
    COLONY,
    DEFECTS_PATH,
    PRIVATE_CREW,
    clip,
    load_dashboard,
    push_event,
    save_dashboard,
    save_private,
)
from crew.llm import complete, gemini_key  # noqa: E402

load_colony_env()

BRIEFS_DIR = PRIVATE_CREW / "briefs"
TEMPLATE = """IN THE DISTRICT COURT
DALLAS COUNTY, TEXAS

Cause No. {cause}

{caption}

PLAINTIFF'S RESPONSE TO {motion_title}

TO THE HONORABLE COURT:

Plaintiff files this response. This draft was generated from packed public records for operator review. It is not filed. It is not legal advice.

I. PACKED RECORD CITATIONS
{citations}

II. ARGUMENT
{argument}

III. PRAYER
Plaintiff asks the Court to deny the motion and grant all relief to which Plaintiff is entitled.

Respectfully submitted,

Bradley Sykes
In Propria Persona
10018 Church Road
Dallas, Texas 75238
(214) 499-4272
Brad@salisroofing.com

CERTIFICATE OF SERVICE
I certify that a true copy of this draft will be served as required when the operator files it.
"""


def packed_citations(limit: int = 12) -> str:
    data = load_json(DEFECTS_PATH, {}) or {}
    lines = []
    for row in (data.get("items") or [])[:limit]:
        flags = ", ".join(f.get("code") or "" for f in (row.get("flags") or []))
        lines.append(
            f"- {row.get('county') or 'Texas'} instrument {row.get('instrument') or 'n/a'} "
            f"({flags or 'defect'}): {clip(str(row.get('label') or ''), 140)}"
        )
    if not lines:
        lines.append("- Packed defect list is empty on this pass.")
    return "\n".join(lines)


def draft_from_motion(motion_text: str, *, cause: str = "DC-26-22025", motion_title: str = "DEFENDANT'S MOTION") -> str:
    cites = packed_citations()
    argument = (
        "The recorded Dallas and Denton instruments already on this Court's file "
        "show double assignment, correction, and notary defects in the CarolCorp / "
        "Private Mortgage Group / Family Benefit Life Insurance Company pipeline. "
        "The motion does not cancel those recordings."
    )
    if gemini_key() and motion_text.strip():
        prompt = (
            "Draft a 250-word argument section for a Texas state-court response. "
            "Cite only these packed instruments. Do not invent numbers. "
            "Do not use the words loan, lender, or borrower. "
            "Do not give legal advice as a conclusion — argue from the recordings.\n\n"
            f"MOTION (excerpt):\n{motion_text[:4000]}\n\n"
            f"PACKED CITATIONS:\n{cites}\n"
        )
        try:
            argument = complete(prompt, max_tokens=500) or argument
        except Exception:  # noqa: BLE001
            pass
    caption = "BRADLEY SYKES, Plaintiff v. CAROLCORP, INC. et al., Defendants"
    return TEMPLATE.format(
        cause=cause,
        caption=caption,
        motion_title=motion_title,
        citations=cites,
        argument=argument.strip(),
    )


def ingest_pdf(path: Path) -> str:
    try:
        from pypdf import PdfReader

        reader = PdfReader(str(path))
        return "\n".join((p.extract_text() or "") for p in reader.pages[:12])[:8000]
    except Exception:  # noqa: BLE001
        return ""


def run(*, motion_path: str = "", use_llm: bool = True) -> dict:
    text = ""
    title = "DEFENDANT'S MOTION"
    if motion_path:
        p = Path(motion_path)
        if p.exists():
            text = ingest_pdf(p) if p.suffix.lower() == ".pdf" else p.read_text(encoding="utf-8", errors="replace")[:8000]
            title = p.stem.replace("_", " ")
    body = draft_from_motion(text, motion_title=title)
    BRIEFS_DIR.mkdir(parents=True, exist_ok=True)
    os.chmod(PRIVATE_CREW, 0o700)
    out = BRIEFS_DIR / f"response-draft-{iso().replace(':', '')[:15]}.txt"
    out.write_text(body)
    save_private("briefs-index.json", {"updated": iso(), "last": str(out), "filed": False})
    dash = load_dashboard()
    dash.setdefault("upgrades", {})
    dash["upgrades"]["briefs"] = {"status": "READY", "filed": False}
    push_event(dash, "analyst", "Motion-response draft ready — operator review, not filed", "scan")
    save_dashboard(dash)
    return {"ok": True, "filed": False, "path": str(out), "chars": len(body), "used_motion": bool(text)}
