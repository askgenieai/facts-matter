"""Gemini Flash backend for the four crew agents.

Tries gemini-2.5-flash first (Brad's spec). Falls back to the models
ops-brain already proved on this key. Never prints the key.
"""
from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parents[1]
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

from common import UA, load_colony_env  # noqa: E402
from crew.bus import load_crew_state, save_crew_state  # noqa: E402

load_colony_env()

MODELS = (
    "gemini-2.5-flash",
    "gemini-3.5-flash-lite",
    "gemini-flash-latest",
    "gemini-2.5-flash-lite",
)

SYS = (
    "You are a Facts Matter colony agent. Public records only. "
    "Not legal advice. Not a Rule 408 communication. "
    "Do not invent instrument numbers, emails, phone numbers, visitor counts, or facts. "
    "Do not mention skip-traced data. Do not use the words loan, lender, or borrower. "
    "Keep claims to packed public records. Return short plain text."
)


def gemini_key() -> str:
    return (os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY") or "").strip()


def complete(prompt: str, *, max_tokens: int = 800) -> str:
    key = gemini_key()
    if not key:
        raise RuntimeError("GEMINI_API_KEY empty")
    state = load_crew_state()
    models = []
    cached = (state.get("gemini_model") or "").strip()
    if cached:
        models.append(cached)
    models.extend([m for m in MODELS if m not in models])
    last_err = "no model"
    payload_base = {
        "system_instruction": {"parts": [{"text": SYS}]},
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": max_tokens},
    }
    for model in models:
        url = (
            "https://generativelanguage.googleapis.com/v1beta/models/"
            + urllib.parse.quote(model, safe=".-")
            + ":generateContent?key="
            + urllib.parse.quote(key)
        )
        req = urllib.request.Request(
            url,
            data=json.dumps(payload_base).encode(),
            headers={"Content-Type": "application/json", "User-Agent": UA, "Accept": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=45) as resp:
                raw = json.loads(resp.read().decode("utf-8", "replace"))
        except urllib.error.HTTPError as exc:
            last_err = f"{model} HTTP {exc.code}"
            continue
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, OSError) as exc:
            last_err = f"{model} {type(exc).__name__}"
            continue
        texts = []
        for cand in raw.get("candidates") or []:
            content = cand.get("content") or {}
            for part in content.get("parts") or []:
                if part.get("text"):
                    texts.append(part["text"])
        out = "\n".join(texts).strip()
        if out:
            state["gemini_model"] = model
            save_crew_state(state)
            return out
        last_err = f"{model} empty"
    raise RuntimeError(last_err)


def summarize(agent: str, payload: dict) -> str:
    blob = json.dumps(payload, indent=2)[:3500]
    prompt = (
        f"Summarize this {agent} run in at most two sentences. "
        "Public records only. Do not invent counts or contacts.\n\n"
        f"{blob}"
    )
    try:
        return complete(prompt, max_tokens=220)
    except Exception as exc:  # noqa: BLE001
        return f"{agent} tools finished; Gemini skipped ({type(exc).__name__})"


def crew_llm():
    """CrewAI LLM wrapper. None if crewai is missing or the key is empty."""
    key = gemini_key()
    if not key:
        return None
    try:
        from crewai import LLM
    except ImportError:
        return None
    state = load_crew_state()
    model = (state.get("gemini_model") or MODELS[0]).strip()
    return LLM(model=f"gemini/{model}", api_key=key, temperature=0.2)
