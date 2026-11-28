#!/usr/bin/env python3
"""One-page-per-agent daily desk brief as a PDF."""
from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

from reportlab.lib.pagesizes import letter
from reportlab.lib.units import inch
from reportlab.pdfgen import canvas

from store import briefs_dir, load, now_iso


def _line(c, x, y, text, size=11, leading=14):
    c.setFont("Times-Roman", size)
    for chunk in _wrap(text, 92):
        c.drawString(x, y, chunk)
        y -= leading
    return y


def _wrap(text: str, width: int) -> list[str]:
    words = (text or "").split()
    if not words:
        return [""]
    lines, cur = [], words[0]
    for w in words[1:]:
        if len(cur) + 1 + len(w) <= width:
            cur += " " + w
        else:
            lines.append(cur)
            cur = w
    lines.append(cur)
    return lines


def build_brief() -> Path:
    agents = load("agents.json").get("agents") or []
    state = load("state.json")
    log = load("log.json")
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    dest_dir = briefs_dir()
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest = dest_dir / f"{today}_Facts_Matter_Desk_Brief.pdf"
    c = canvas.Canvas(str(dest), pagesize=letter)
    width, height = letter
    by_id = {a.get("id"): a for a in (state.get("agents") or [])}
    sends = log.get("sends") or []

    for agent in agents:
        aid = agent["id"]
        row = by_id.get(aid) or {}
        y = height - 0.85 * inch
        c.setFont("Times-Bold", 16)
        c.drawString(0.85 * inch, y, "FACTS MATTER — Daily desk brief")
        y -= 18
        c.setFont("Times-Roman", 10)
        c.drawString(0.85 * inch, y, f"{today}  ·  {agent['name']}  ·  public records only")
        y -= 22
        c.line(0.85 * inch, y, width - 0.85 * inch, y)
        y -= 22
        y = _line(c, 0.85 * inch, y, f"Status: {row.get('status') or 'idle'}", 12, 16)
        y = _line(c, 0.85 * inch, y, f"Current target: {(row.get('target') or {}).get('org') or 'none'}")
        y = _line(c, 0.85 * inch, y, f"Last sent: {row.get('last_sent') or 'none'}")
        y = _line(c, 0.85 * inch, y, f"Total sent: {row.get('sent_count') or 0}")
        y -= 8
        y = _line(c, 0.85 * inch, y, "Evidence page: https://askgenieai.github.io/facts-matter/" + agent.get("url", ""), 10, 13)
        y -= 10
        c.setFont("Times-Bold", 12)
        c.drawString(0.85 * inch, y, "Queue")
        y -= 16
        queue = row.get("queue") or []
        if not queue:
            y = _line(c, 0.85 * inch, y, "Empty.")
        for item in queue[:8]:
            y = _line(c, 0.85 * inch, y, "• " + (item.get("org") or ""))
        y -= 10
        c.setFont("Times-Bold", 12)
        c.drawString(0.85 * inch, y, "Sends on this desk")
        y -= 16
        mine = [s for s in sends if s.get("agent") == aid]
        today_rows = [s for s in mine if (s.get("at") or "").startswith(today)]
        y = _line(c, 0.85 * inch, y, f"Today: {len(today_rows)}  ·  All-time on file: {len(mine)}")
        y -= 6
        show = today_rows or mine[-6:]
        if not show:
            y = _line(c, 0.85 * inch, y, "No sends logged.")
        for item in show[-8:]:
            y = _line(
                c,
                0.85 * inch,
                y,
                f"{(item.get('at') or '')[:16]}  {item.get('org') or ''}  —  {item.get('subject') or ''}",
                10,
                13,
            )
            if y < 1.4 * inch:
                break
        y -= 12
        c.setFont("Times-Bold", 12)
        c.drawString(0.85 * inch, y, "Replies")
        y -= 16
        y = _line(
            c,
            0.85 * inch,
            y,
            "Reply capture is not wired. Check the Facts Matter tips mailbox for incoming mail.",
        )
        y -= 18
        c.setFont("Times-Italic", 9)
        c.drawString(0.85 * inch, 0.7 * inch, "Not legal advice. Public records only. No personal-harm files.")
        c.showPage()
    c.save()
    return dest
