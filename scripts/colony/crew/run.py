#!/usr/bin/env python3
"""Facts Matter colony crew CLI.

  .venv-py312/bin/python scripts/colony/crew/run.py hunter
  .venv-py312/bin/python scripts/colony/crew/run.py recruiter
  .venv-py312/bin/python scripts/colony/crew/run.py analyst
  .venv-py312/bin/python scripts/colony/crew/run.py guard
  .venv-py312/bin/python scripts/colony/crew/run.py cycle
  .venv-py312/bin/python scripts/colony/crew/run.py test

Recruiter never sends. Public /colony/ HTML is untouched — this engine
lives under scripts/colony/crew/ so GitHub Pages does not publish it.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parents[1]
ROOT = SCRIPTS.parents[1]
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

from common import load_colony_env  # noqa: E402

load_colony_env()


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Facts Matter CrewAI colony")
    p.add_argument(
        "job",
        choices=(
            "hunter",
            "recruiter",
            "analyst",
            "guard",
            "cycle",
            "test",
            "notify-operator",
            "stamp",
            "clerks",
            "tweets",
            "graph",
            "forensics",
            "edgar",
            "voice",
            "osint",
            "briefs",
            "pages",
            "upgrades",
        ),
    )
    p.add_argument("--crew", action="store_true", help="Also run a CrewAI Agent kickoff")
    p.add_argument("--fast", action="store_true", default=True, help="Skip hunt.py Crawl4AI (default)")
    p.add_argument("--crawl", action="store_true", help="Allow hunt.py county-clerk crawl")
    p.add_argument("--no-llm", action="store_true", help="Skip Gemini summaries")
    p.add_argument("--no-alert", action="store_true", help="Guard Dog: do not SMS Brad")
    p.add_argument("--message", default="", help="Operator SMS body for notify-operator")
    p.add_argument("--county", action="store_true", help="Stamp county PDFs too")
    p.add_argument("--motion", default="", help="Path to a defendant motion for briefs")
    return p.parse_args(argv)


def run_job(name: str, args: argparse.Namespace) -> dict:
    fast = not args.crawl
    if args.crew:
        from crew.agents import run_crew_named

        return run_crew_named(name, fast=fast)
    if name == "hunter":
        from crew.hunter import run

        return run(fast=fast, use_llm=not args.no_llm)
    if name == "recruiter":
        from crew.recruiter import run

        return run(use_llm=not args.no_llm)
    if name == "analyst":
        from crew.analyst import run

        return run(use_llm=not args.no_llm)
    if name == "guard":
        from crew.guard import run

        return run(use_llm=not args.no_llm, alert=not args.no_alert)
    if name == "stamp":
        from crew.stamp import run

        return run(mode="all" if args.county else "priority", include_county=args.county)
    if name == "clerks":
        from crew.clerks import run

        return run(alert=not args.no_alert)
    if name == "tweets":
        from crew.tweets import run

        return run()
    if name == "graph":
        from crew.graph import run

        return run()
    if name == "forensics":
        from crew.forensics import run

        return run()
    if name == "edgar":
        from crew.edgar import run

        return run(alert=not args.no_alert)
    if name == "voice":
        from crew.voice_hold import run

        return run()
    if name == "osint":
        from crew.osint import run

        return run()
    if name == "briefs":
        from crew.briefs import run

        return run(motion_path=args.motion, use_llm=not args.no_llm)
    if name == "pages":
        from crew.stamp import run

        return run(mode="pages")
    raise ValueError(name)


def cycle(args: argparse.Namespace) -> dict:
    hunter = run_job("hunter", args)
    analyst = run_job("analyst", args)
    recruiter = run_job("recruiter", args)
    guard = run_job("guard", args)
    assert recruiter.get("sent") == 0
    assert recruiter.get("send_armed") is False
    return {"hunter": hunter, "analyst": analyst, "recruiter": recruiter, "guard": guard, "sent": 0}


def upgrades(args: argparse.Namespace) -> dict:
    """Install-order smoke of upgrades 1–10. Voice and tweets stay HELD. No outreach."""
    args.no_alert = True
    out = {}
    for name in ("stamp", "clerks", "tweets", "graph", "forensics", "edgar", "voice", "osint", "briefs", "pages"):
        try:
            out[name] = run_job(name, args)
        except Exception as exc:  # noqa: BLE001
            out[name] = {"ok": False, "error": f"{type(exc).__name__}: {exc}"}
    out["ok"] = all(isinstance(v, dict) and v.get("ok", True) for k, v in out.items() if k != "ok")
    out["recruiter_held"] = True
    out["voice_held"] = (out.get("voice") or {}).get("status") == "HELD"
    out["tweets_held"] = (out.get("tweets") or {}).get("status") == "HELD"
    return out


def self_test(args: argparse.Namespace) -> dict:
    """Fast cycle plus Gemini probe. No outreach. Guard does not SMS."""
    os.environ["FACTS_MATTER_CREW_FAST"] = "1"
    args.no_alert = True
    from crew.llm import complete, gemini_key

    probe = {"keyed": bool(gemini_key()), "model": "", "error": ""}
    if probe["keyed"]:
        try:
            text = complete('Say only: {"ok":true}', max_tokens=40)
            probe["ok"] = True
            probe["chars"] = len(text)
            from crew.bus import load_crew_state

            probe["model"] = load_crew_state().get("gemini_model") or ""
        except Exception as exc:  # noqa: BLE001
            probe["ok"] = False
            probe["error"] = f"{type(exc).__name__}: {exc}"
    else:
        probe["ok"] = False
        probe["error"] = "GEMINI_API_KEY empty"
    result = cycle(args)
    result["gemini"] = probe
    result["recruiter_held"] = result["recruiter"].get("send_armed") is False
    return result


def notify_operator(body: str) -> dict:
    import os

    from crew.bus import CREW_SEND_ARMED

    if CREW_SEND_ARMED:
        return {"ok": False, "error": "refusing operator SMS while crew send is armed"}
    to_phone = (os.environ.get("FACTS_MATTER_OPERATOR_SMS") or "").strip()
    if not to_phone:
        return {"ok": False, "error": "FACTS_MATTER_OPERATOR_SMS empty"}
    try:
        import budget
        import recruit

        gate = budget.authorize("guard", "sms_api_credits", 0.01, "Crew live operator notice")
        if not gate.get("ok"):
            return {"ok": False, "error": gate.get("reason")}
        channel = recruit.send_sms(to_phone, body[:220])
        return {"ok": True, "channel": channel}
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "error": f"{type(exc).__name__}: {exc}"}


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    if args.job == "notify-operator":
        body = (args.message or "").strip() or (
            "Facts Matter colony crew is live. Hunter 6h, Recruiter 8h HELD, "
            "Analyst on hunter, Guard Dog 30m. No outreach until you confirm."
        )
        out = notify_operator(body)
    elif args.job == "cycle":
        out = cycle(args)
    elif args.job == "test":
        out = self_test(args)
    elif args.job == "upgrades":
        out = upgrades(args)
    else:
        out = run_job(args.job, args)
    print(json.dumps(out, indent=2, default=str)[:8000])
    if args.job == "recruiter" and out.get("sent"):
        print("ERROR: recruiter sent while HELD", file=sys.stderr)
        return 2
    if args.job == "test" and not out.get("recruiter_held"):
        return 2
    return 0 if out.get("ok", True) else 1


if __name__ == "__main__":
    raise SystemExit(main())
