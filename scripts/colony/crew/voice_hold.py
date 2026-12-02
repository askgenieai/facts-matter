"""Voice outreach — BUILD ONLY. No calls tonight.

TCPA: no voice without consent. Recruiter HELD applies. Do not call Carol,
Jim, Amy, Nick, John Bristol, or any defendant. Homeowners only, 8am–9pm
local, and only after Brad confirms.
"""
from __future__ import annotations

import os
import sys
from pathlib import Path
from zoneinfo import ZoneInfo

SCRIPTS = Path(__file__).resolve().parents[1]
ROOT = SCRIPTS.parents[1]
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

from common import iso, load_colony_env  # noqa: E402
from crew.bus import (  # noqa: E402
    PRIVATE_CREW,
    load_dashboard,
    push_event,
    save_dashboard,
    save_private,
)

load_colony_env()

SCRIPT = (
    "Hello, this is a message from the Facts Matter Project. "
    "We're contacting you because your property at [address] may have a defective title "
    "connected to CarolCorp. Please visit factsmatterproject.org for more information. "
    "This is not a sales call."
)
BLOCKLIST = (
    "carol l. ussery",
    "carol ussery",
    "ussery",
    "james d. eggleston",
    "jim eggleston",
    "eggleston",
    "amy sayre",
    "nick zuetel",
    "john bristol",
    "david c. schneider",
    "private mortgage group",
    "carolcorp",
    "pmg fund",
)
WINDOW_START = 8
WINDOW_END = 21  # 9 PM local
TZ = ZoneInfo("America/Chicago")
VOICE_SEND = False


def send_allowed() -> bool:
    if VOICE_SEND:
        return False  # still hard-held even if flipped here
    if (os.environ.get("FACTS_MATTER_VOICE_SEND") or "").strip() == "1":
        return False
    return False


def in_window(now=None) -> bool:
    from datetime import datetime

    now = now or datetime.now(TZ)
    return WINDOW_START <= now.hour < WINDOW_END


def blocked(name: str) -> bool:
    blob = (name or "").lower()
    return any(b in blob for b in BLOCKLIST)


def telnyx_ready() -> bool:
    return bool((os.environ.get("TELNYX_API_KEY") or "").strip() and (os.environ.get("TELNYX_FROM") or "").strip())


def eleven_ready() -> bool:
    return bool((os.environ.get("ELEVENLABS_API_KEY") or os.environ.get("ELEVEN_API_KEY") or "").strip())


def run(*, use_llm: bool = False) -> dict:
    log = {
        "updated": iso(),
        "status": "HELD",
        "send_armed": False,
        "script": SCRIPT,
        "window": "08:00-21:00 America/Chicago",
        "blocklist": "defendants / Carol / Jim / notaries / named officers — homeowners only after confirm",
        "calls": 0,
        "events": [],
        "telnyx_from_set": telnyx_ready(),
        "voice_clone_keyed": eleven_ready(),
        "note": "Script built. Test tomorrow. Deploy after Brad confirms. No calls tonight.",
    }
    try:
        PRIVATE_CREW.mkdir(parents=True, exist_ok=True)
        os.chmod(PRIVATE_CREW, 0o700)
        (PRIVATE_CREW / "voice-script.txt").write_text(SCRIPT + "\n")
    except OSError:
        pass
    save_private("voice-log.json", log)
    dash = load_dashboard()
    dash.setdefault("upgrades", {})
    dash["upgrades"]["voice"] = {"status": "HELD", "calls": 0, "window": "08:00-21:00 CT"}
    push_event(dash, "recruiter", "Voice HELD — script ready, no calls", "hold")
    save_dashboard(dash)
    return {
        "ok": True,
        "status": "HELD",
        "calls": 0,
        "send_armed": False,
        "in_window": in_window(),
        "telnyx_from_set": telnyx_ready(),
        "voice_clone_keyed": eleven_ready(),
        "script": SCRIPT,
    }
