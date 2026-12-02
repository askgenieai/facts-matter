"""CrewAI tool wrappers around the four colony jobs."""
from __future__ import annotations

import json
from typing import Type

from pydantic import BaseModel, Field

try:
    from crewai.tools import BaseTool
except ImportError:  # pragma: no cover
    BaseTool = object  # type: ignore


class EmptyArgs(BaseModel):
    pass


class FastArgs(BaseModel):
    fast: bool = Field(default=True, description="Skip Crawl4AI hunt.py clerks")


class HunterTool(BaseTool):
    name: str = "hunter_scan"
    description: str = (
        "Scan CFPB, Google News, CourtListener, and DFW county clerk indexes "
        "for CarolCorp/PMG/FBLIC/ICM/UWM/McCarthy Holthus hits. Writes new_targets.json. "
        "Does not invent emails or phones."
    )
    args_schema: Type[BaseModel] = FastArgs

    def _run(self, fast: bool = True) -> str:
        from crew.hunter import run

        return json.dumps(run(fast=fast, use_llm=False), indent=2)


class RecruiterTool(BaseTool):
    name: str = "recruiter_compose"
    description: str = (
        "Compose short public-records outreach from Hunter targets. "
        "ALWAYS held. Does not send email or SMS."
    )
    args_schema: Type[BaseModel] = EmptyArgs

    def _run(self) -> str:
        from crew.recruiter import run

        return json.dumps(run(use_llm=False), indent=2)


class AnalystTool(BaseTool):
    name: str = "analyst_defects"
    description: str = (
        "Read hunter documents and packed patterns. Flag double assignments, "
        "void instruments, Sayre notarizations, corrections, backdates, blank fields, "
        "wrong instrument numbers. Write defects_master.json. Generate receipt drafts. Do not send."
    )
    args_schema: Type[BaseModel] = EmptyArgs

    def _run(self) -> str:
        from crew.analyst import run

        return json.dumps(run(use_llm=False), indent=2)


class GuardTool(BaseTool):
    name: str = "guard_watch"
    description: str = (
        "Fingerprint privatemortgagegroup.com, NMLS 244917/2524161, ekdlaw.com, "
        "thompsoncoe.com, mccarthy-holthus.com, and DC-26-22025. Archive hashes. "
        "www.privatemortgagegroup.com is ONLINE unless a fetch fails — never call that SITE DOWN."
    )
    args_schema: Type[BaseModel] = EmptyArgs

    def _run(self) -> str:
        from crew.guard import run

        return json.dumps(run(use_llm=False, alert=True), indent=2)


class StampTool(BaseTool):
    name: str = "stamp_evidence"
    description: str = "Stamp packed evidence files. Writes a public sha256 manifest. Proof files stay private."
    args_schema: Type[BaseModel] = EmptyArgs

    def _run(self) -> str:
        from crew.stamp import run

        return json.dumps(run(mode="new"), indent=2)


class ClerkTool(BaseTool):
    name: str = "clerk_watch"
    description: str = "Poll Dallas, Collin, Denton, Tarrant, Rockwall clerk indexes for named entities. SMS Brad on a new instrument number."
    args_schema: Type[BaseModel] = EmptyArgs

    def _run(self) -> str:
        from crew.clerks import run

        return json.dumps(run(alert=True), indent=2)


class GraphTool(BaseTool):
    name: str = "entity_graph"
    description: str = "Rebuild the clickable CarolCorp entity map JSON from packed entities and connections."
    args_schema: Type[BaseModel] = EmptyArgs

    def _run(self) -> str:
        from crew.graph import run

        return json.dumps(run(), indent=2)
