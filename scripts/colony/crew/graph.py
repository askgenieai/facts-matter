"""Interactive entity map JSON from entities.json + packed connections.

Writes data/scheme-graph.json for /carolcorp/scheme/. No home addresses,
personal emails, or phones. Carol / CarolCorp at the center.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parents[1]
ROOT = SCRIPTS.parents[1]
if str(SCRIPTS) not in sys.path:
    sys.path.insert(0, str(SCRIPTS))

from common import iso, load_colony_env, load_json, save_json  # noqa: E402
from crew.bus import COLONY, clip, load_dashboard, push_event, save_dashboard, save_private  # noqa: E402

load_colony_env()

ENTITIES_PATH = ROOT / "content" / "entities.json"
OUT_PATH = ROOT / "data" / "scheme-graph.json"
PUBLIC_OUT = COLONY / "scheme-graph.json"

# Packed recorded / SOS / wall facts only. Instrument numbers, not streets.
PACKED_EDGES = (
    ("ussery", "carolcorp-inc", "principal of", ""),
    ("ussery", "carolcorp-llc", "principal of", ""),
    ("ussery", "pmg-llc", "principal of", "NMLS 244917"),
    ("ussery", "pmg-fund-1", "member / assignor", "self-dealing assignments"),
    ("ussery", "pmg-fund-manager", "named member", "Texas PIR"),
    ("carolcorp-inc", "pmg-llc", "same shop", ""),
    ("carolcorp-inc", "icm", "assigned to", "202100086404"),
    ("carolcorp-inc", "icm", "assigned to", "202100149340"),
    ("icm", "fblic", "assigned to", "202100149341"),
    ("fblic", "sn-servicing", "serviced by", ""),
    ("sn-servicing", "fblic", "routes payments to", ""),
    ("sayre", "carolcorp-inc", "notarized by", "202100086404"),
    ("sayre", "icm", "notarized by", "202100149340"),
    ("sayre", "august-rei", "listed with", "Dallas notary / August REI"),
    ("bristol", "icm", "trustee for", ""),
    ("zuetel", "pmg-llc", "document prep", ""),
    ("zuetel", "carolcorp-inc", "document prep", ""),
    ("eggleston", "pmg-fund-manager", "registered agent", "SOS 0804942120"),
    ("eggleston", "ussery", "counsel for", "Bar 06482700"),
    ("eggleston-king-davis", "eggleston", "firm of", ""),
    ("pmg-fund-manager", "pmg-fund-1", "manager of", ""),
    ("pmg-llc", "pmg-fund-1", "assigned to", "double assignment"),
    ("shasteen", "carolcorp-inc", "originator", "NMLS 1098861"),
    ("duffy", "pmg-fund-1", "manager of", "SEC Form D"),
    ("mitchell", "carolcorp-inc", "notarized by", "Collin"),
    ("sn-servicing", "arkley", "affiliate of", ""),
    ("fblic", "us-bank", "related trustee", "Denton 2026-11461"),
    ("icm", "gsr", "recorded face / map name", "cite ICM"),
)


def _href(ent: dict) -> str:
    h = (ent.get("href") or "").strip()
    if h.startswith("http"):
        return h
    if h:
        return "../../" + h.lstrip("/")
    return "../../carolcorp/"


def _instruments_for(eid: str, name: str, defects: list[dict]) -> list[str]:
    needles = {eid.lower(), (name or "").lower()}
    out = []
    seen = set()
    for row in defects:
        blob = " ".join(str(row.get(k) or "") for k in ("entity", "label", "instrument", "id")).lower()
        if not any(n and n in blob for n in needles if len(n) > 3):
            # still attach CarolCorp packed defects to the hub
            if eid not in {"carolcorp-inc", "carolcorp-llc", "ussery", "pmg-llc", "pmg-fund-1"}:
                continue
        num = str(row.get("instrument") or "").strip()
        if num and num not in seen:
            seen.add(num)
            out.append(num)
        if len(out) >= 12:
            break
    return out


def build() -> dict:
    spec = load_json(ENTITIES_PATH, {}) or {}
    defects = list((load_json(COLONY / "defects_master.json", {}) or {}).get("items") or [])
    entities = list(spec.get("entities") or [])
    nodes = []
    id_ok = set()
    for ent in entities:
        eid = ent.get("id") or ""
        if not eid:
            continue
        if ent.get("offline") or eid in {
            "everett",
            "haynes-boone",
            "jernigan",
            "bergreen",
            "powers",
        }:
            continue
        id_ok.add(eid)
        counts = ent.get("counts") or {}
        total = int(counts.get("total") or 0)
        nodes.append(
            {
                "id": eid,
                "name": ent.get("name") or eid,
                "chip": ent.get("chip") or "",
                "kind": ent.get("kind") or "entity",
                "group": ent.get("group") or "",
                "role": clip(str(ent.get("role") or ""), 180),
                "status": ent.get("status") or "",
                "href": _href(ent),
                "wall": total,
                "people": list(ent.get("people") or [])[:8],
                "instruments": _instruments_for(eid, ent.get("name") or "", defects),
                "center": eid in {"ussery", "carolcorp-inc", "carolcorp-llc"},
            }
        )
    name_to_id = {}
    for ent in entities:
        name_to_id[(ent.get("name") or "").lower()] = ent.get("id")
        for a in ent.get("aliases") or []:
            name_to_id.setdefault(str(a).lower(), ent.get("id"))
    edges = []
    seen_e = set()
    for src, dst, rel, inst in PACKED_EDGES:
        if src not in id_ok or dst not in id_ok:
            continue
        key = (src, dst, rel, inst)
        if key in seen_e:
            continue
        seen_e.add(key)
        edges.append({"source": src, "target": dst, "rel": rel, "instrument": inst})
    # people[] named-on links
    for ent in entities:
        eid = ent.get("id") or ""
        for person in ent.get("people") or []:
            pid = name_to_id.get(str(person).lower())
            if not pid or pid == eid or pid not in id_ok:
                continue
            key = (pid, eid, "named on", "")
            if key in seen_e:
                continue
            seen_e.add(key)
            edges.append({"source": pid, "target": eid, "rel": "named on", "instrument": ""})
    graph = {
        "updated": iso(),
        "title": "CarolCorp enterprise map",
        "center": "ussery",
        "nodes": nodes,
        "edges": edges,
        "count": len(nodes),
        "connections": len(edges),
        "note": "Packed public-record connections. Click a node for instruments. No home addresses.",
    }
    return graph


def run(*, use_llm: bool = False) -> dict:
    graph = build()
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    save_json(OUT_PATH, graph)
    save_json(PUBLIC_OUT, graph)
    save_private("scheme-graph.json", {"nodes": graph["count"], "edges": graph["connections"]})
    dash = load_dashboard()
    dash.setdefault("upgrades", {})
    dash["upgrades"]["graph"] = {"status": "LIVE", "nodes": graph["count"], "edges": graph["connections"]}
    push_event(dash, "analyst", f"Entity map {graph['count']} nodes / {graph['connections']} links", "scan")
    save_dashboard(dash)
    return {"ok": True, "nodes": graph["count"], "edges": graph["connections"], "path": "data/scheme-graph.json"}
