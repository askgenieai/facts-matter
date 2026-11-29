#!/usr/bin/env python3
"""Colony spend gate. Every paid API call goes through authorize() first.

Logs live in WAR_ROOM/FACTS_MATTER_SECURITY/budget/ — never on GitHub Pages.
Public rules: content/colony/budget-rules.json
"""
from __future__ import annotations

import argparse
import fcntl
import json
import sys
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import ROOT, iso, load_json, save_json

RULES_PATH = ROOT / "content" / "colony" / "budget-rules.json"
SPEND_LOG_PATH = ROOT / "content" / "colony" / "spending-log.json"
BUDGET_DIR = Path.home() / "WAR_ROOM" / "FACTS_MATTER_SECURITY" / "budget"
CONFIG_PATH = BUDGET_DIR / "config.json"
TX_PATH = BUDGET_DIR / "transactions.json"
DONATIONS_PATH = BUDGET_DIR / "donations.json"
LOCK_PATH = BUDGET_DIR / ".lock"
LIFETIME_CEILING = 100.0

DEFAULT_RULES = {
    "max_per_transaction": 20,
    "daily_spending_cap_percent": 50,
    "low_balance_alert": 50,
    "require_admin_approval_above": 50,
    "approved_categories": [
        "domain_registration",
        "email_api_credits",
        "sms_api_credits",
        "proxy_ips",
        "people_search_lookups",
        "hosting_costs",
    ],
    "blocked_categories": ["everything_else"],
    "alert_email": "factsmatter.tips@gmail.com",
}


class BudgetBlocked(RuntimeError):
    pass


def money(n) -> float:
    return round(float(n or 0), 2)


def utc_today() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def load_rules() -> dict:
    data = load_json(RULES_PATH, dict(DEFAULT_RULES))
    out = dict(DEFAULT_RULES)
    out.update(data or {})
    return out


def default_config() -> dict:
    rules = load_rules()
    return {
        "token": "",
        "last_known_balance": 0,
        "paypal_status": "not_created",
        "paypal_business_email": rules.get("alert_email") or "factsmatter.tips@gmail.com",
        "paypal_business_name": "B&N Digital Holdings Trust",
        "paypal_dba": "Facts Matter",
        "currency": "USD",
        "updated": iso(),
    }


def load_config() -> dict:
    cfg = default_config()
    cfg.update(load_json(CONFIG_PATH, {}) or {})
    return cfg


def load_transactions() -> list:
    data = load_json(TX_PATH, [])
    if isinstance(data, dict):
        return list(data.get("transactions") or [])
    return list(data or [])


def load_donations() -> list:
    data = load_json(DONATIONS_PATH, [])
    if isinstance(data, dict):
        return list(data.get("donations") or [])
    return list(data or [])


@contextmanager
def locked():
    BUDGET_DIR.mkdir(parents=True, exist_ok=True)
    fh = open(LOCK_PATH, "a+")
    fcntl.flock(fh, fcntl.LOCK_EX)
    try:
        yield
    finally:
        fcntl.flock(fh, fcntl.LOCK_UN)
        fh.close()


def _write_config(cfg: dict) -> None:
    cfg = dict(cfg)
    cfg["updated"] = iso()
    save_json(CONFIG_PATH, cfg)


def daily_spent(transactions: list | None = None, day: str | None = None) -> float:
    day = day or utc_today()
    total = 0.0
    for tx in transactions if transactions is not None else load_transactions():
        if not tx.get("ok"):
            continue
        if tx.get("kind") != "spend":
            continue
        if str(tx.get("date") or "")[:10] != day:
            continue
        total += money(tx.get("amount"))
    return money(total)


def working_balance(cfg: dict | None = None) -> float:
    """Recorded PayPal desk balance, or remaining lifetime ceiling if that desk is $0."""
    cfg = cfg or load_config()
    recorded = money(cfg.get("last_known_balance"))
    if recorded > 0:
        return recorded
    return money(load_spend_log().get("remaining_usd"))


def daily_cap(rules: dict | None = None, cfg: dict | None = None) -> float:
    rules = rules or load_rules()
    cfg = cfg or load_config()
    pct = float(rules.get("daily_spending_cap_percent") or 0) / 100.0
    return money(working_balance(cfg) * pct)


def default_spend_log() -> dict:
    return {
        "ceiling_usd": LIFETIME_CEILING,
        "ask_above_usd": 20,
        "spent_usd": 0,
        "remaining_usd": LIFETIME_CEILING,
        "currency": "USD",
        "entries": [],
    }


def load_spend_log() -> dict:
    data = load_json(SPEND_LOG_PATH, default_spend_log()) or {}
    out = default_spend_log()
    out.update(data)
    out["entries"] = list(out.get("entries") or [])
    spent = money(sum(money(e.get("amount")) for e in out["entries"] if e.get("ok") is not False))
    out["spent_usd"] = spent
    ceiling = money(out.get("ceiling_usd") or LIFETIME_CEILING)
    out["ceiling_usd"] = ceiling
    out["remaining_usd"] = money(max(0, ceiling - spent))
    return out


def save_spend_log(log: dict) -> None:
    log = dict(log)
    spent = money(sum(money(e.get("amount")) for e in (log.get("entries") or []) if e.get("ok") is not False))
    ceiling = money(log.get("ceiling_usd") or LIFETIME_CEILING)
    log["spent_usd"] = spent
    log["ceiling_usd"] = ceiling
    log["remaining_usd"] = money(max(0, ceiling - spent))
    log["updated"] = iso()
    save_json(SPEND_LOG_PATH, log)


def lifetime_spent() -> float:
    return money(load_spend_log().get("spent_usd"))


def append_spend_log(entry: dict) -> dict:
    log = load_spend_log()
    rows = list(log.get("entries") or [])
    rows.append(entry)
    log["entries"] = rows
    save_spend_log(log)
    return log


def _append_tx(tx: dict) -> dict:
    rows = load_transactions()
    rows.append(tx)
    save_json(TX_PATH, rows)
    return tx


def authorize(
    agent: str,
    category: str,
    amount: float,
    why: str,
    *,
    admin_approved: bool = False,
) -> dict:
    """Return {ok, reason, amount, new_balance, tx}. Logs every attempt."""
    amount = money(amount)
    agent = (agent or "unknown").strip()
    category = (category or "").strip()
    why = (why or "").strip()
    if amount <= 0:
        return {
            "ok": True,
            "reason": "zero-cost, not logged",
            "amount": 0,
            "new_balance": money(load_config().get("last_known_balance")),
            "tx": None,
        }

    with locked():
        rules = load_rules()
        cfg = load_config()
        txs = load_transactions()
        recorded = money(cfg.get("last_known_balance"))
        balance = working_balance(cfg)
        approved = set(rules.get("approved_categories") or [])
        max_tx = money(rules.get("max_per_transaction") or 0)
        need_admin = money(rules.get("require_admin_approval_above") or 0)
        cap = daily_cap(rules, cfg)
        spent = daily_spent(txs)
        low = money(rules.get("low_balance_alert") or 0)

        ceiling = money(rules.get("lifetime_ceiling_usd") or LIFETIME_CEILING)
        lifetime = lifetime_spent()
        reason = ""
        if category not in approved:
            reason = f"category {category} is not approved"
        elif amount > max_tx and not admin_approved:
            reason = f"${amount:.2f} exceeds max_per_transaction ${max_tx:.2f} — stop and ask"
        elif need_admin and amount > need_admin and not admin_approved:
            reason = f"${amount:.2f} requires admin approval above ${need_admin:.2f} — stop and ask"
        elif lifetime + amount > ceiling + 1e-9:
            reason = f"lifetime ceiling ${ceiling:.2f} (already spent ${lifetime:.2f})"
        elif balance <= 0:
            reason = "no colony funds remaining"
        elif amount > balance:
            reason = f"${amount:.2f} exceeds balance ${balance:.2f}"
        elif spent + amount > cap + 1e-9:
            reason = f"daily cap ${cap:.2f} (already spent ${spent:.2f} today)"

        ok = not reason
        new_balance = money(balance - amount) if ok else balance
        tx = {
            "at": iso(),
            "date": utc_today(),
            "kind": "spend",
            "ok": ok,
            "agent": agent,
            "category": category,
            "amount": amount,
            "why": why,
            "new_balance": new_balance,
            "reason": reason or "authorized",
            "admin_approved": bool(admin_approved),
            "low_balance": new_balance < low if ok else balance < low,
        }
        txs.append(tx)
        save_json(TX_PATH, txs)
        append_spend_log(
            {
                "at": tx["at"],
                "service": category,
                "agent": agent,
                "item": why,
                "amount": amount,
                "ok": ok,
                "reason": tx["reason"],
            }
        )
        if ok and recorded > 0:
            cfg["last_known_balance"] = new_balance
            _write_config(cfg)
        return {
            "ok": ok,
            "reason": tx["reason"],
            "amount": amount,
            "new_balance": new_balance,
            "tx": tx,
        }


def require(agent: str, category: str, amount: float, why: str, **kwargs) -> dict:
    gate = authorize(agent, category, amount, why, **kwargs)
    if not gate.get("ok"):
        raise BudgetBlocked(gate.get("reason") or "blocked")
    return gate


def set_balance(amount: float, why: str = "operator recorded PayPal balance") -> dict:
    amount = money(amount)
    with locked():
        cfg = load_config()
        prev = money(cfg.get("last_known_balance"))
        cfg["last_known_balance"] = amount
        _write_config(cfg)
        tx = {
            "at": iso(),
            "date": utc_today(),
            "kind": "balance_set",
            "ok": True,
            "agent": "operator",
            "category": "balance_set",
            "amount": amount,
            "why": why,
            "previous_balance": prev,
            "new_balance": amount,
            "reason": "operator set balance",
            "admin_approved": True,
            "low_balance": amount < money(load_rules().get("low_balance_alert")),
        }
        _append_tx(tx)
        return tx


def record_donation(
    amount: float,
    *,
    tier: str = "",
    email: str = "",
    note: str = "",
    paypal_txn: str = "",
) -> dict:
    amount = money(amount)
    with locked():
        cfg = load_config()
        balance = money(cfg.get("last_known_balance"))
        new_balance = money(balance + amount)
        cfg["last_known_balance"] = new_balance
        _write_config(cfg)
        row = {
            "at": iso(),
            "date": utc_today(),
            "amount": amount,
            "tier": str(tier or ""),
            "email": (email or "").strip(),
            "note": (note or "").strip(),
            "paypal_txn": (paypal_txn or "").strip(),
            "new_balance": new_balance,
        }
        rows = load_donations()
        rows.append(row)
        save_json(DONATIONS_PATH, rows)
        tx = {
            "at": row["at"],
            "date": row["date"],
            "kind": "donation",
            "ok": True,
            "agent": "donor",
            "category": "donation",
            "amount": amount,
            "why": f"tier {row['tier'] or 'unspecified'}".strip(),
            "new_balance": new_balance,
            "reason": "donation recorded",
            "admin_approved": True,
            "low_balance": new_balance < money(load_rules().get("low_balance_alert")),
            "donor_email": row["email"],
        }
        _append_tx(tx)
        return row


def month_summary(month: str | None = None) -> dict:
    month = month or datetime.now(timezone.utc).strftime("%Y-%m")
    incoming = 0.0
    outgoing = 0.0
    for d in load_donations():
        if str(d.get("date") or "").startswith(month):
            incoming += money(d.get("amount"))
    for tx in load_transactions():
        if not tx.get("ok"):
            continue
        if str(tx.get("date") or "").startswith(month) is False:
            continue
        if tx.get("kind") == "spend":
            outgoing += money(tx.get("amount"))
    return {
        "month": month,
        "total_in": money(incoming),
        "total_out": money(outgoing),
        "net": money(incoming - outgoing),
    }


def snapshot() -> dict:
    rules = load_rules()
    cfg = load_config()
    txs = load_transactions()
    dons = load_donations()
    spent = daily_spent(txs)
    cap = daily_cap(rules, cfg)
    balance = money(cfg.get("last_known_balance"))
    low = money(rules.get("low_balance_alert"))
    return {
        "rules": rules,
        "config": {
            **{k: v for k, v in cfg.items() if k != "token"},
            "has_token": bool(cfg.get("token")),
        },
        "balance": balance,
        "daily_spent": spent,
        "daily_cap": cap,
        "daily_utilization_percent": money((spent / cap * 100) if cap else 0),
        "low_balance": balance < low,
        "low_balance_alert": low,
        "paypal_status": cfg.get("paypal_status") or "not_created",
        "transactions": txs[-200:],
        "donations": dons[-200:],
        "month": month_summary(),
        "alert_email": rules.get("alert_email"),
    }


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Facts Matter colony budget")
    sub = p.add_subparsers(dest="cmd")
    sub.add_parser("status")
    sb = sub.add_parser("set-balance")
    sb.add_argument("amount", type=float)
    sb.add_argument("--why", default="operator recorded PayPal balance")
    dn = sub.add_parser("donate")
    dn.add_argument("amount", type=float)
    dn.add_argument("--tier", default="")
    dn.add_argument("--email", default="")
    dn.add_argument("--note", default="")
    au = sub.add_parser("authorize")
    au.add_argument("agent")
    au.add_argument("category")
    au.add_argument("amount", type=float)
    au.add_argument("why")
    au.add_argument("--admin", action="store_true")
    args = p.parse_args(argv)
    cmd = args.cmd or "status"
    if cmd == "status":
        snap = snapshot()
        print(json.dumps({k: snap[k] for k in ("balance", "daily_spent", "daily_cap", "low_balance", "paypal_status", "month")}, indent=2))
        return 0
    if cmd == "set-balance":
        print(json.dumps(set_balance(args.amount, args.why), indent=2))
        return 0
    if cmd == "donate":
        print(json.dumps(record_donation(args.amount, tier=args.tier, email=args.email, note=args.note), indent=2))
        return 0
    if cmd == "authorize":
        gate = authorize(args.agent, args.category, args.amount, args.why, admin_approved=args.admin)
        print(json.dumps({k: gate[k] for k in ("ok", "reason", "amount", "new_balance")}, indent=2))
        return 0 if gate["ok"] else 2
    p.print_help()
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
