"""CrewAI agent definitions. Tools do the work; Gemini writes the summary."""
from __future__ import annotations

import json

from crew.llm import crew_llm, summarize


SYS_EXTRA = (
    "Public records only. Do not invent contacts, instrument numbers, or SENT counts. "
    "Recruiter is HELD. PMG www is ONLINE — MONITORING unless a fetch failed."
)


def _agent(role: str, goal: str, backstory: str, tools: list):
    from crewai import Agent

    llm = crew_llm()
    kwargs = dict(
        role=role,
        goal=goal,
        backstory=backstory + " " + SYS_EXTRA,
        tools=tools,
        verbose=False,
        allow_delegation=False,
        max_iter=2,
    )
    if llm is not None:
        kwargs["llm"] = llm
    return Agent(**kwargs)


def hunter_agent():
    from crew.tools import HunterTool

    return _agent(
        "Hunter",
        "Find new public-record targets and documents. Update new_targets.json.",
        "You scan county clerks, CourtListener, CFPB, and Google News for CarolCorp, PMG, FBLIC, ICM, UWM, BMG, and McCarthy Holthus.",
        [HunterTool()],
    )


def recruiter_agent():
    from crew.tools import RecruiterTool

    return _agent(
        "Recruiter",
        "Compose short one-question public-records notices. Do not send.",
        "You skip-trace only when a key exists. You rotate factsmatterproject.org From addresses. Outreach is HELD until Brad confirms.",
        [RecruiterTool()],
    )


def analyst_agent():
    from crew.tools import AnalystTool

    return _agent(
        "Analyst",
        "Flag title defects and draft receipt emails. Do not send.",
        "You compare instruments against packed double-assignment, void, Sayre, correction, backdate, blank-field, and wrong-number patterns.",
        [AnalystTool()],
    )


def guard_agent():
    from crew.tools import GuardTool

    return _agent(
        "Guard Dog",
        "Watch target sites and DC-26-22025. Archive hashes. Alert Brad on a scrub.",
        "You fingerprint PMG, NMLS, and defense-counsel sites. A Cloudflare email hash is not a content change. Apex TLS alert 80 is not SITE DOWN.",
        [GuardTool()],
    )


def kick(name: str, agent, prompt: str) -> str:
    try:
        from crewai import Crew, Process, Task
    except ImportError:
        return summarize(name, {"note": "crewai not installed"})
    task = Task(
        description=prompt,
        expected_output="Two sentences. Public records only. No invented contacts.",
        agent=agent,
    )
    crew = Crew(agents=[agent], tasks=[task], process=Process.sequential, verbose=False)
    try:
        return str(crew.kickoff())
    except Exception as exc:  # noqa: BLE001
        return f"{name} crew skipped ({type(exc).__name__}: {exc})"


def run_named(name: str, fast: bool = True) -> dict:
    """Run tools first, then optional CrewAI summary."""
    if name == "hunter":
        from crew.hunter import run as job

        result = job(fast=fast, use_llm=True)
        return result
    if name == "recruiter":
        from crew.recruiter import run as job

        return job(use_llm=True)
    if name == "analyst":
        from crew.analyst import run as job

        return job(use_llm=True)
    if name == "guard":
        from crew.guard import run as job

        return job(use_llm=True)
    raise ValueError(name)


def run_crew_named(name: str, fast: bool = True) -> dict:
    result = run_named(name, fast=fast)
    builders = {
        "hunter": hunter_agent,
        "recruiter": recruiter_agent,
        "analyst": analyst_agent,
        "guard": guard_agent,
    }
    prompt = (
        f"Call your tool once if needed, then summarize this {name} JSON in two sentences. "
        f"Do not send outreach. Do not invent facts.\n{json.dumps(result)[:2500]}"
    )
    try:
        result["crew"] = kick(name, builders[name](), prompt)
    except Exception as exc:  # noqa: BLE001
        result["crew"] = f"crew skipped ({type(exc).__name__})"
    return result
