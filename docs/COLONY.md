# Facts Matter Colony — live vs keys

The Colony sits beside the five departments. It does not rebuild the evidence wall, Find Your Name, or the 22 shelves. The Builder never writes `content/wall.json`.

## Live after this deploy (no key)

- `/colony/` — four agents, the loop, safety rails, public counts
- `/colony/intake/` — Builder upload form (FormSubmit to `factsmatter.tips@gmail.com`)
- `/colony/desk/` — **aggregates only** for Hunter CFPB/Reddit leads. No those lead names, emails, or source URLs
- `/colony/households/` — public status board for the 35 Find Your Name households (names + cities already on the wall). Emails, phones, and social URLs stay off this page
- GitHub Action `colony.yml` every 6 hours (`12 */6 * * *`) plus manual dispatch
- Hunter engine is **Crawl4AI** (stealth browser, async, Markdown/JSON, no API key, no credit cap). TinyFish Search/Fetch is the backup layer when `TINYFISH_API_KEY` is set (free key at agent.tinyfish.ai).
- Hunter scanners that run without keys: CFPB complaint API, Google News RSS, SEC EDGAR, Wayback CDX, DNS/SSL/crt.sh, plus Crawl4AI on clerk/BBB/Reddit/NMLS/SOS/industry pages (Reddit OAuth and CourtListener token still help when present; skips are still logged)
- Recruiter compose + suppression + 72-hour follow-up clock (does not send until armed)
- Contact Finder seeds a private card for each of the 35 households (homeowner + co-owner on the deed), writes a physical-mail HTML+QR pack, and an operator people-search pack
- Builder five-step verifier on a private staging file
- Guard Dog already live on Legal Team and Challenge
- Scan log including **zero-hit** runs
- Hash-only `content/colony/seen.json` so the Action can dedupe without storing PII

Public GitHub Actions cannot keep household names. The Action commits counts. Lead bodies persist when you run `python3 scripts/colony/tick.py` on this Mac (writes `WAR_ROOM/FACTS_MATTER_SECURITY/colony/`) or when `COLONY_LEADS_WEBHOOK` is set.

## Needs a key / account to turn on

| Job | Secret / account | What it does |
|---|---|---|
| Persist Action leads | `COLONY_LEADS_WEBHOOK` | POST new private leads off-repo. Use a private inbox worker, not a public gist. |
| Contactable outreach list | gitignored `content/colony/private-leads.json` or `COLONY_LEADS_JSON` | Recruiter only mails rows with `outreach: true`, `adult: true`, a public-record `address`, and an `email`. |
| Suppression list | gitignored `content/colony/suppression.json` or `COLONY_SUPPRESSION_JSON` | Checked before every send. Copy `suppression.example.json`. |
| Recruiter actually sending mail | `FACTS_MATTER_COLONY_SEND=1` **and** SendGrid or SMTP | The Action does **not** auto-arm from mailbox keys. Set the secret to the literal `1`. |
| Voice drop / SMS | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM`, optional `TWILIO_VOICE_FROM` | Used only when the lead has `consent_voice` or `consent_sms` true. TCPA. |
| Google reviews | `GOOGLE_PLACES_API_KEY` | Places text search + review text. Skipped without the key. |
| Reddit search | `REDDIT_CLIENT_ID` + `REDDIT_CLIENT_SECRET` | OAuth app (script/installed). Anonymous JSON is 403 from this host and from Actions. |
| CourtListener dockets | `COURTLISTENER_TOKEN` | v4 API requires a free token from courtlistener.com. |
| Facebook public posts | page token (Graph search is closed) | Logged skip until a page token exists. |
| TinyFish backup search | `TINYFISH_API_KEY` | Free Search/Fetch. Hunter uses Crawl4AI first; TinyFish for quick queries. |
| PMG change ntfy | `COLONY_NTFY_TOPIC` (server-side only) | Pings when privatemortgagegroup.com or its DNS/SSL changes. Never bake the topic into public JS. |
| Nextdoor | none available | Logged skip every scan. |
| PACER | PACER login (paid) | Logged skip. CourtListener is the public docket path. |
| County clerks / BBB | Crawl4AI stealth | Dallas/Collin/Denton/Tarrant/Rockwall `*.tx.publicsearch.us` plus BBB search. Login walls and bot pages are logged. New instruments go to Builder staging (`needs_clerk_check`). Do not auto-publish to the wall. |
| Site-visit conversion | `visit_webhook` in `content/site.json` plus `COLONY_VISITS_JSON` | Find Your Name `?h=` → DELIVERED. PDF open on a household card → ENGAGED. Legal Team / complaint → ENGAGED / ACTIVE. Empty webhook means Pages cannot persist visits. Do not put an ntfy topic in public JS. |
| Social DMs | Facebook / LinkedIn / Instagram app | Recruiter composes `draft_human`. Auto-send needs an app token. Operator pack has search URLs. |
| Direct emails | `HUNTER_API_KEY`, `PDL_API_KEY`, `SERPAPI_KEY` | People-search sites captcha this host. Paste verified emails into gitignored `private-households.json` or secret `COLONY_HOUSEHOLDS_JSON`. Do not invent addresses. |
| Overlay contact cards | `COLONY_HOUSEHOLDS_JSON` | Merge extra family adults / emails without committing them. |
| Visit log | `COLONY_VISITS_JSON` | Array of `{id, event, at}` for the Finder to bump household status. |

## Safety rails (code)

- No outreach under 18 (`adult` must be `true`)
- Suppression list checked before send
- Notice identifies as automated from B&N Digital Holdings Trust
- Public records only; template is verbatim from `content/colony/agents.json`
- CAN-SPAM unsubscribe URL (`https://factsmatterproject.org/unsubscribe/`) + postal address on every email
- TCPA: no voice/SMS without consent flags
- One follow-up maximum, then cold list
- Five intake steps before anything is even *ready* for a files/ drop
- Rule 408 names never pass the Builder
- Recruiter will not email a Reddit username
- One attempt per channel per person. Family is a bridge to the homeowner, not a target
- Never contact anyone marked `adult: false`
- Contact Finder never invents emails or attaches false-friend hits
- Recruiter consumes a household channel only when `FACTS_MATTER_COLONY_SEND=1`

## Operator commands (this Mac)

```
.venv-py312/bin/python scripts/colony/hunt.py --all
python3 scripts/colony/hunt.py
python3 scripts/colony/find_contacts.py
python3 scripts/colony/recruit.py
python3 scripts/colony/build.py
python3 scripts/colony/tick.py
.venv-py312/bin/python scripts/colony/crew/run.py test
.venv-py312/bin/python scripts/colony/crew/run.py cycle
```

## CrewAI layer (`scripts/colony/crew/`)

Public `/colony/` stays HTML. CrewAI agents live under `scripts/colony/crew/` so Pages does not publish Python.

- Hunter every 6h (`.github/workflows/hunter.yml`) → `new_targets.json`
- Recruiter every 8h (`.github/workflows/recruiter.yml`) → `outreach_log.json` — **HELD, does not send** even if `FACTS_MATTER_COLONY_SEND=1`
- Analyst after Hunter (`.github/workflows/analyst.yml`) → `defects_master.json` + WAR_ROOM receipt drafts
- Guard Dog every 30m (`.github/workflows/guard_dog.yml`) → `guard_log.json`
- Dashboard `colony_dashboard.json` on `/ops/`

Gemini: `gemini-2.5-flash` first, then ops-brain fallback (`gemini-3.5-flash-lite`). PACER skipped (paid). PDL skipped while the key is empty. Recruiter send stays off until Brad confirms.

`python3 scripts/colony/hunt.py` re-execs `.venv-py312` (Python 3.12) so Crawl4AI can load. Crawl4AI does not install on the Mac’s Python 3.14. `--all` ignores the 2h/4h/6h/daily/weekly due clocks.

This project uses Crawl4AI (https://github.com/unclecode/crawl4ai) for web data extraction.

Private Contact Finder pack: `~/WAR_ROOM/FACTS_MATTER_SECURITY/colony/contact-finder.html`

Physical-mail letters: `~/WAR_ROOM/FACTS_MATTER_SECURITY/colony/mail/{id}.html` (print; not auto-mailed)

Paste verified emails into `~/WAR_ROOM/FACTS_MATTER_SECURITY/colony/private-households.json` under `people[].emails` as `{ "email": "…", "source": "truepeoplesearch", "found_at": "ISO" }`. Set `adult: false` on any minor. Do not commit that file.

Private desk: `~/WAR_ROOM/FACTS_MATTER_SECURITY/colony/desk.html`

Copy `content/colony/leads.example.json` → `private-leads.json` and add real contactable rows by hand. Copy `staging.example.json` → `private-staging.json` (or the WAR_ROOM copy) for Builder.

To put a quarantined PDF on the wall: confirm the clerk index yourself, drop the file into `files/`, run `npm run rebuild`. Do not ask the Builder to write the wall.

## Facebook / Nextdoor / BBB / clerks — integration points

- Facebook: Graph `/{page-id}/feed` with a page access token. Search API is gone.
- Nextdoor: no public API. Manual watch of DFW neighborhood posts.
- BBB: Crawl4AI hits `https://www.bbb.org/search` by entity name.
- Dallas / Collin / Denton / Tarrant / Rockwall clerks: `https://{county}.tx.publicsearch.us/` via Crawl4AI stealth. Hits with an instrument number go to Builder staging. Operator still drops the PDF into `files/` and rebuilds.
- PACER: paid login. Hunter logs the skip and uses CourtListener.

Each skipped source is still logged so a zero-hit scan proves the Hunter ran.
