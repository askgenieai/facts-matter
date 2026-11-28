#!/usr/bin/env python3
"""Hunter scrape engine: Crawl4AI (stealth, async) + TinyFish backup.

Crawl4AI is free, local, and needs no API key. TinyFish Search/Fetch is the
backup layer when TINYFISH_API_KEY is set (free key at agent.tinyfish.ai).
Paid scrape APIs are not used.
"""
from __future__ import annotations

import asyncio
import json
import os
import ssl
import socket
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

os.environ.setdefault("CRAWL4AI_NO_CLOUD_NOTICE", "1")

from common import UA, fetch

ENGINE_NAME = "Crawl4AI"
BACKUP_NAME = "TinyFish"
PAGE_TIMEOUT_MS = 25000
MANY_LIMIT = 8


def _markdown_of(result: Any) -> str:
    md = getattr(result, "markdown", None)
    if md is None:
        return ""
    if isinstance(md, str):
        return md
    return (
        getattr(md, "raw_markdown", None)
        or getattr(md, "fit_markdown", None)
        or str(md)
    )


def crawl4ai_available() -> bool:
    try:
        import crawl4ai  # noqa: F401
        return True
    except ImportError:
        return False


def tinyfish_key() -> str:
    return (os.environ.get("TINYFISH_API_KEY") or "").strip()


def engine_info() -> dict:
    return {
        "engine": ENGINE_NAME,
        "backup": BACKUP_NAME,
        "stealth": True,
        "async": True,
        "credits": "none",
        "crawl4ai_installed": crawl4ai_available(),
        "tinyfish_keyed": bool(tinyfish_key()),
    }


def _short_err(exc: Any) -> str:
    text = str(exc or "").replace("\n", " ")
    if "ERR_NAME_NOT_RESOLVED" in text:
        return "DNS name not resolved"
    if "ERR_SSL_PROTOCOL_ERROR" in text or "SSL: TLSV1" in text:
        return "TLS/SSL handshake failed"
    if "HTTP 403" in text or "403" in text and "anti-bot" in text.lower():
        return "HTTP 403"
    return text[:220]


def _pack(url: str, *, success: bool, markdown: str = "", status: Any = None, error: str = "", engine: str = ENGINE_NAME, extra: dict | None = None) -> dict:
    row = {
        "url": url,
        "success": bool(success),
        "markdown": markdown or "",
        "status": status,
        "error": error or "",
        "engine": engine,
    }
    if extra:
        row.update(extra)
    return row


def urllib_get(url: str, timeout: int = 25, headers: dict | None = None) -> dict:
    try:
        raw = fetch(url, timeout=timeout, headers=headers)
        text = raw.decode("utf-8", "replace")
        return _pack(url, success=True, markdown=text, status=200, engine="urllib")
    except (OSError, urllib.error.URLError, TimeoutError, UnicodeDecodeError) as exc:
        return _pack(url, success=False, error=str(exc), engine="urllib")


async def _crawl_many_async(urls: list[str], *, js_code: str | None = None) -> list[dict]:
    from crawl4ai import AsyncWebCrawler, BrowserConfig, CrawlerRunConfig

    browser = BrowserConfig(
        headless=True,
        enable_stealth=True,
        verbose=False,
        user_agent=UA,
        light_mode=True,
    )
    run = CrawlerRunConfig(
        wait_until="domcontentloaded",
        page_timeout=PAGE_TIMEOUT_MS,
        mean_delay=0.2,
        semaphore_count=min(4, max(1, len(urls))),
        js_code=js_code,
        scan_full_page=False,
        verbose=False,
        check_robots_txt=False,
        remove_overlay_elements=True,
    )
    out: list[dict] = []
    async with AsyncWebCrawler(config=browser) as crawler:
        # One URL at a time in the same browser so a dead host cannot poison the batch.
        for url in urls:
            try:
                result = await crawler.arun(url=url, config=run)
            except Exception as exc:  # noqa: BLE001
                out.append(_pack(url, success=False, error=_short_err(exc)))
                continue
            if result is None:
                out.append(_pack(url, success=False, error="empty result"))
                continue
            ok = bool(getattr(result, "success", False))
            err = ""
            if not ok:
                err = _short_err(getattr(result, "error_message", None) or getattr(result, "error", None) or "crawl failed")
            out.append(
                _pack(
                    getattr(result, "url", None) or url,
                    success=ok,
                    markdown=_markdown_of(result),
                    status=getattr(result, "status_code", None),
                    error=err,
                    extra={"title": getattr(result, "title", None) or ""},
                )
            )
    return out


def crawl_many(urls: list[str], *, js_code: str | None = None) -> list[dict]:
    """Deep scrape with Crawl4AI stealth. Falls back to urllib per URL."""
    clean = [u for u in urls if u][:MANY_LIMIT]
    if not clean:
        return []
    if crawl4ai_available():
        try:
            return asyncio.run(_crawl_many_async(clean, js_code=js_code))
        except RuntimeError:
            loop = asyncio.new_event_loop()
            try:
                return loop.run_until_complete(_crawl_many_async(clean, js_code=js_code))
            finally:
                loop.close()
        except Exception as exc:  # noqa: BLE001 — engine must not kill the Hunter
            fallback = [urllib_get(u) for u in clean]
            for row in fallback:
                if not row.get("success"):
                    row["error"] = _short_err(exc) + ("; " + row["error"] if row.get("error") else "")
            return fallback
    return [urllib_get(u) for u in clean]


def crawl_one(url: str, *, js_code: str | None = None) -> dict:
    rows = crawl_many([url], js_code=js_code)
    return rows[0] if rows else _pack(url, success=False, error="no result")


def tinyfish_search(query: str, *, purpose: str = "Facts Matter public-records watch") -> tuple[list[dict], str]:
    key = tinyfish_key()
    if not key:
        return [], "TinyFish idle — set TINYFISH_API_KEY (free at agent.tinyfish.ai)"
    try:
        from tinyfish import TinyFish
    except ImportError:
        return [], "tinyfish package missing"
    try:
        client = TinyFish(api_key=key, timeout=40)
        resp = client.search.query(query, purpose=purpose, location="United States", language="en")
    except Exception as exc:  # noqa: BLE001
        return [], f"tinyfish search: {exc}"
    rows = []
    results = getattr(resp, "results", None) or getattr(resp, "items", None) or []
    if isinstance(resp, dict):
        results = resp.get("results") or resp.get("items") or []
    for item in list(results)[:10]:
        if isinstance(item, dict):
            title = item.get("title") or ""
            url = item.get("url") or item.get("link") or ""
            snippet = item.get("snippet") or item.get("text") or ""
        else:
            title = getattr(item, "title", "") or ""
            url = getattr(item, "url", "") or getattr(item, "link", "") or ""
            snippet = getattr(item, "snippet", "") or getattr(item, "text", "") or ""
        if title or url:
            rows.append({"title": title, "url": url, "snippet": snippet, "engine": BACKUP_NAME, "query": query})
    return rows, "ok"


def tinyfish_fetch(urls: list[str]) -> tuple[list[dict], str]:
    key = tinyfish_key()
    if not key:
        return [], "TinyFish idle — set TINYFISH_API_KEY (free at agent.tinyfish.ai)"
    try:
        from tinyfish import TinyFish
    except ImportError:
        return [], "tinyfish package missing"
    try:
        client = TinyFish(api_key=key, timeout=60)
        resp = client.fetch.get_contents(urls=urls[:10], format="markdown")
    except Exception as exc:  # noqa: BLE001
        return [], f"tinyfish fetch: {exc}"
    out = []
    results = getattr(resp, "results", None) or []
    if isinstance(resp, dict):
        results = resp.get("results") or []
    for item in results:
        if isinstance(item, dict):
            url = item.get("url") or ""
            text = item.get("text") or item.get("markdown") or ""
            title = item.get("title") or ""
        else:
            url = getattr(item, "url", "") or ""
            text = getattr(item, "text", "") or getattr(item, "markdown", "") or ""
            title = getattr(item, "title", "") or ""
        out.append(_pack(url, success=bool(text), markdown=text, engine=BACKUP_NAME, extra={"title": title}))
    return out, "ok"


def dns_snapshot(host: str) -> dict:
    ips: list[str] = []
    err = ""
    try:
        for family, _type, _proto, _canon, sockaddr in socket.getaddrinfo(host, 443):
            ip = sockaddr[0]
            if ip not in ips:
                ips.append(ip)
    except OSError as exc:
        err = str(exc)
    return {"host": host, "ips": ips, "error": err}


def ssl_snapshot(host: str, port: int = 443) -> dict:
    ctx = ssl.create_default_context()
    try:
        with socket.create_connection((host, port), timeout=15) as raw:
            with ctx.wrap_socket(raw, server_hostname=host) as sock:
                cert = sock.getpeercert() or {}
        subject = {}
        for part in cert.get("subject") or ():
            for k, v in part:
                subject[k] = v
        issuer = {}
        for part in cert.get("issuer") or ():
            for k, v in part:
                issuer[k] = v
        sans = []
        for typ, val in cert.get("subjectAltName") or ():
            if typ == "DNS":
                sans.append(val)
        return {
            "host": host,
            "not_before": cert.get("notBefore") or "",
            "not_after": cert.get("notAfter") or "",
            "subject": subject.get("commonName") or "",
            "issuer": issuer.get("organizationName") or issuer.get("commonName") or "",
            "san": sans[:40],
            "error": "",
        }
    except OSError as exc:
        return {"host": host, "error": str(exc), "not_after": "", "issuer": "", "san": [], "subject": ""}


def crtsh_names(host: str) -> list[str]:
    url = "https://crt.sh/?" + urllib.parse.urlencode({"q": f"%.{host}", "output": "json"})
    try:
        raw = fetch(url, timeout=25)
        rows = json.loads(raw.decode())
    except (OSError, urllib.error.URLError, json.JSONDecodeError, UnicodeDecodeError, TimeoutError):
        return []
    names: list[str] = []
    seen = set()
    for row in rows[:400]:
        blob = str(row.get("name_value") or "")
        for name in blob.split("\n"):
            n = name.strip().lower().rstrip(".")
            if n and n not in seen:
                seen.add(n)
                names.append(n)
            if len(names) >= 80:
                return names
    return names
