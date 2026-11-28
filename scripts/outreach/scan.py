#!/usr/bin/env python3
"""Pull published mailto: addresses from a whitelist of official pages.

Skips LinkedIn, social networks, and personal webmail. Role-desk local-parts
only (press, media, tips, oig, complaints, and similar).
"""
from __future__ import annotations

import re
import time
import urllib.robotparser
from html import unescape
from urllib.parse import urljoin, urlparse, unquote

import requests
from bs4 import BeautifulSoup

from store import email_key, load, now_iso, save

UA = "FactsMatterDesk/1.0 (+https://askgenieai.github.io/facts-matter/)"
TIMEOUT = 20
DELAY = 2.0
SKIP_HOSTS = {
    "linkedin.com",
    "www.linkedin.com",
    "facebook.com",
    "www.facebook.com",
    "twitter.com",
    "x.com",
    "instagram.com",
    "www.instagram.com",
}
SKIP_EMAIL_DOMAINS = {
    "gmail.com",
    "yahoo.com",
    "hotmail.com",
    "outlook.com",
    "aol.com",
    "icloud.com",
    "me.com",
    "proton.me",
    "protonmail.com",
}
SKIP_DOMAIN_NEEDLES = ("settlement", "classaction", "connect")
ALLOW_ORG_DOMAINS = {
    "nmls.org",
    "texasbar.com",
    "texastribune.org",
    "propublica.org",
    "dallasnews.com",
    "dallascounty.org",
}
ROLE_PARTS = (
    "press",
    "media",
    "news",
    "tips",
    "communications",
    "publicaffairs",
    "public-affairs",
    "oig",
    "hotline",
    "complaint",
    "consumer",
    "ombuds",
    "barcomm",
    "cdcpublic",
    "whistle",
    "congress",
    "info",
    "contact",
    "pio",
    "pao",
)
MAILTO_RE = re.compile(r"mailto:([^?#'\"\s>]+)", re.I)
EMAIL_RE = re.compile(r"[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}", re.I)


def allowed_email(addr: str) -> bool:
    addr = email_key(addr)
    if not re.fullmatch(r"[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}", addr):
        return False
    if addr.startswith("noreply") or addr.startswith("no-reply"):
        return False
    local, _, domain = addr.partition("@")
    if domain in SKIP_EMAIL_DOMAINS or any(n in domain for n in SKIP_DOMAIN_NEEDLES):
        return False
    host = domain.split(":")[0]
    if host in SKIP_HOSTS:
        return False
    official = domain.endswith(".gov") or domain.endswith(".mil") or domain.endswith(".us") or domain in ALLOW_ORG_DOMAINS
    if not official:
        return False
    blob = local.replace(".", "").replace("_", "").replace("-", "")
    return any(part in blob or part in local for part in ROLE_PARTS)


def robots_ok(url: str, session: requests.Session) -> bool:
    parsed = urlparse(url)
    robots_url = f"{parsed.scheme}://{parsed.netloc}/robots.txt"
    rp = urllib.robotparser.RobotFileParser()
    try:
        res = session.get(robots_url, timeout=TIMEOUT)
        if res.status_code >= 400:
            return True
        rp.parse(res.text.splitlines())
        return rp.can_fetch(UA, url)
    except requests.RequestException:
        return True


def extract_emails(html: str, base: str) -> set[str]:
    found: set[str] = set()
    for raw in MAILTO_RE.findall(html or ""):
        found.add(unquote(unescape(raw)).strip())
    soup = BeautifulSoup(html or "", "html.parser")
    for a in soup.select("a[href]"):
        href = a.get("href") or ""
        if href.lower().startswith("mailto:"):
            found.add(unquote(href.split(":", 1)[1].split("?", 1)[0]).strip())
        abs_url = urljoin(base, href)
        host = urlparse(abs_url).hostname or ""
        if host in SKIP_HOSTS:
            continue
    for match in EMAIL_RE.findall(soup.get_text(" ", strip=True)):
        found.add(match.strip())
    cleaned = set()
    for item in found:
        item = item.strip(".,;()[]<>\\/\"'`").lower()
        if allowed_email(item):
            cleaned.add(item)
    return cleaned


def scan() -> dict:
    db = load("contacts.json")
    pages = db.get("scan_pages") or []
    contacts = db.get("contacts") or []
    known = {email_key(c.get("email")) for c in contacts}
    session = requests.Session()
    session.headers.update({"User-Agent": UA, "Accept": "text/html"})
    added = 0
    errors = []
    for page in pages:
        url = page.get("url") or ""
        agent = page.get("agent")
        if not url or not agent:
            continue
        host = urlparse(url).hostname or ""
        if host in SKIP_HOSTS:
            continue
        if not robots_ok(url, session):
            errors.append({"url": url, "error": "robots.txt disallows fetch"})
            continue
        try:
            res = session.get(url, timeout=TIMEOUT)
            res.raise_for_status()
        except requests.RequestException as exc:
            errors.append({"url": url, "error": str(exc)})
            time.sleep(DELAY)
            continue
        for addr in sorted(extract_emails(res.text, url)):
            if addr in known:
                for row in contacts:
                    if email_key(row.get("email")) != addr:
                        continue
                    agents = row.setdefault("agents", [])
                    if agent not in agents:
                        agents.append(agent)
                continue
            slug = addr.split("@", 1)[0].replace(".", "-")[:40]
            contacts.append(
                {
                    "id": f"scan-{agent}-{slug}",
                    "agents": [agent],
                    "org": page.get("label") or urlparse(url).hostname,
                    "role": "Published contact on official page",
                    "email": addr,
                    "jurisdiction": "",
                    "beat": agent,
                    "source_url": url,
                    "priority": 4,
                    "found_at": now_iso(),
                }
            )
            known.add(addr)
            added += 1
        time.sleep(DELAY)
    db["contacts"] = contacts
    db["updated"] = now_iso()
    db["last_scan"] = {"at": now_iso(), "added": added, "errors": errors[:12]}
    save("contacts.json", db)
    return db["last_scan"]
