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
