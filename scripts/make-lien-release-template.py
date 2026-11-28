#!/usr/bin/env python3
"""One-page fillable lien-release request. Mail certified to CarolCorp."""
from __future__ import annotations

import os
import subprocess
from pathlib import Path

from reportlab.lib.colors import Color, black, white
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "files/homeowners/templates/Lien-Release-Request-CarolCorp.pdf"

INK = Color(0.07, 0.07, 0.07)
MUTED = Color(0.35, 0.35, 0.35)
LINE = Color(0.55, 0.55, 0.55)
W, H = letter
LEFT = 72
RIGHT = W - 72
WIDTH = RIGHT - LEFT


def wrap(c: canvas.Canvas, text: str, x: float, y: float, font="Times-Roman", size=11, leading=15, color=INK) -> float:
    c.setFillColor(color)
    c.setFont(font, size)
    words = text.split()
    line = ""
    for w in words:
        trial = (line + " " + w).strip()
        if c.stringWidth(trial, font, size) <= WIDTH:
            line = trial
        else:
            c.drawString(x, y, line)
            y -= leading
            line = w
    if line:
        c.drawString(x, y, line)
        y -= leading
    return y


def field(c: canvas.Canvas, name: str, x: float, y: float, width: float, height=16):
    c.acroForm.textfield(
        name=name,
        x=x,
        y=y - 3,
        width=width,
        height=height,
        borderWidth=0.6,
        borderColor=LINE,
        fillColor=white,
        textColor=black,
        forceBorder=True,
        fontSize=10,
        fontName="Times-Roman",
    )


def labeled_field(c: canvas.Canvas, label: str, name: str, y: float, width: float | None = None) -> float:
    c.setFillColor(INK)
    c.setFont("Times-Roman", 11)
    c.drawString(LEFT, y, label)
    lw = c.stringWidth(label + "  ", "Times-Roman", 11)
    fw = (RIGHT - LEFT - lw) if width is None else width
    field(c, name, LEFT + lw, y - 1, fw)
    return y - 22


def main() -> int:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    c = canvas.Canvas(str(OUT), pagesize=letter)
    c.setTitle("Lien release request — CarolCorp Inc")
    c.setAuthor("Facts Matter")
    c.setSubject("Template letter. Fill the blanks. Mail certified to 8404 Fisher Dr, Frisco TX 75033.")

    y = H - 56
    c.setFillColor(INK)
    c.setFont("Times-Bold", 11)
    c.drawString(LEFT, y, "FACTS MATTER")
    c.setFont("Times-Roman", 9)
    c.setFillColor(MUTED)
    c.drawRightString(RIGHT, y, "Fill the blanks. Print. Mail certified.")
    y -= 10
    c.setStrokeColor(LINE)
    c.setLineWidth(0.6)
    c.line(LEFT, y, RIGHT, y)
    y -= 28

    c.setFillColor(INK)
    c.setFont("Times-Bold", 13)
    c.drawString(LEFT, y, "Written request to release the lien")
    y -= 18
    y = wrap(
        c,
        "Send this to CarolCorp Inc, 8404 Fisher Dr, Frisco, TX 75033. Use certified mail, return receipt requested. Keep a copy of the letter, the green card, and the instruments you downloaded.",
        LEFT,
        y,
        size=10,
        leading=13,
        color=MUTED,
    )
    y -= 10

    y = labeled_field(c, "Date:", "date", y)
    y -= 6

    c.setFillColor(INK)
    c.setFont("Times-Bold", 11)
    c.drawString(LEFT, y, "CarolCorp Inc")
    y -= 14
    c.setFont("Times-Roman", 11)
    c.drawString(LEFT, y, "8404 Fisher Dr")
    y -= 14
    c.drawString(LEFT, y, "Frisco, TX 75033")
    y -= 22

    c.setFont("Times-Italic", 10)
    c.setFillColor(MUTED)
    c.drawString(LEFT, y, "Sent by certified mail, return receipt requested")
    y -= 22

    c.setFillColor(INK)
    c.setFont("Times-Bold", 11)
    c.drawString(LEFT, y, "Re: Request to release the recorded lien on my house")
    y -= 24

    y = labeled_field(c, "My name:", "homeowner_name", y)
    y = labeled_field(c, "Property address:", "property_address", y)
    y = labeled_field(c, "County:", "county", y)
    y = labeled_field(c, "Instrument number(s):", "instrument_numbers", y)
    y = labeled_field(c, "Legal description:", "legal", y)
    y -= 4

    body = [
        "I am the homeowner of the house named above. A recorded instrument with the number above sits on my title. I pulled that instrument from the county clerk.",
        "I demand that CarolCorp Inc, Private Mortgage Group LLC, and PMG Fund 1 LLC file a release of this lien with the county clerk where the house sits, and mail me a file-stamped copy at the address below.",
        "If you say you no longer hold this lien, put in writing who does, and attach the recorded assignment.",
        "Texas Finance Code §343.108 requires a release of lien after payoff, and it requires action on a written request. This letter is that request.",
        "I keep a copy of this letter and the certified-mail receipt.",
    ]
    for para in body:
        y = wrap(c, para, LEFT, y, size=11, leading=15)
        y -= 6

    y -= 4
    y = labeled_field(c, "Mailing address:", "mailing_address", y)
    y = labeled_field(c, "Phone:", "phone", y, width=220)
    y = labeled_field(c, "Email:", "email", y)
    y -= 8

    c.setFillColor(INK)
    c.setFont("Times-Roman", 11)
    c.drawString(LEFT, y, "Signature:")
    c.setStrokeColor(LINE)
    c.line(LEFT + 62, y - 1, LEFT + 280, y - 1)
    c.drawString(LEFT + 300, y, "Date signed:")
    field(c, "date_signed", LEFT + 372, y - 1, 110)
    y -= 28

    c.setFont("Times-Italic", 10)
    c.setFillColor(MUTED)
    c.drawString(LEFT, y, "Enclosures: copies of the recorded instrument(s) I downloaded.")
    y -= 22

    c.setStrokeColor(LINE)
    c.line(LEFT, y, RIGHT, y)
    y -= 14
    y = wrap(
        c,
        "This is a template for a homeowner who found a recorded instrument on this house. It is not legal advice. Facts Matter publishes public records. It does not represent you.",
        LEFT,
        y,
        size=8.5,
        leading=11,
        color=MUTED,
    )

    c.showPage()
    c.save()
    os.chmod(OUT, 0o644)
    subprocess.call(["xattr", "-c", str(OUT)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    print(f"Wrote {OUT} ({OUT.stat().st_size} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
