# Colony crew (CrewAI)

Public `/colony/` is GitHub Pages HTML. This engine lives here so Python is not published.

Four agents, one job each, Gemini Flash, shared JSON:

| Agent | Schedule | Output |
|---|---|---|
| Hunter | every 6h | `content/colony/new_targets.json` |
| Recruiter | every 8h | `content/colony/outreach_log.json` — **HELD, does not send** |
| Analyst | after Hunter | `content/colony/defects_master.json` + receipt drafts in WAR_ROOM |
| Guard Dog | every 30m | `content/colony/guard_log.json` |

Dashboard: `content/colony/colony_dashboard.json` packed to `data/colony/colony_dashboard.json` for `/ops/`.

```
.venv-py312/bin/python scripts/colony/crew/run.py test
.venv-py312/bin/python scripts/colony/crew/run.py cycle
.venv-py312/bin/python scripts/colony/crew/run.py hunter --crew
```

Outreach stays held until Brad confirms. `FACTS_MATTER_COLONY_SEND=1` does not arm this recruiter.

## Upgrades

| Job | Live? | Notes |
|---|---|---|
| `stamp` / `pages` | LIVE | Whole-file + page-level stamps. Proofs in WAR_ROOM. Public `ots-manifest.json` is sha256 only. |
| `clerks` | LIVE | Polls 5 county indexes. Portal email signup still needs Brad's login. SMS on new instrument. |
| `tweets` | HELD | Queues instrument + entity copy. No addresses/phones. No live post until Brad confirms. |
| `graph` | LIVE | `data/scheme-graph.json` on `/carolcorp/scheme/`. |
| `forensics` | LIVE | Local Sayre stamp comparison. Indicators, not a verdict. |
| `edgar` | LIVE | Free `data.sec.gov` for UWM Holdings + PMG Fund I. |
| `voice` | HELD | Script only. No calls. 8am–9pm CT. Homeowners only after Brad confirms. |
| `osint` | PRIVATE | Dossiers in WAR_ROOM. Not on Pages. |
| `briefs` | READY | Drafts in WAR_ROOM. Not filed. |

```
.venv-py312/bin/python scripts/colony/crew/run.py upgrades --no-alert
```
