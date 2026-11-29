# FACTS MATTER — door status

Update this file every session. The next session should be able to act from this page alone.

Live site: https://askgenieai.github.io/facts-matter/ — **HTTP 404 as of 2026-11-28 19:26 CST**. `github.com/askgenieai/facts-matter` and `api.github.com/users/askgenieai` also 404. Local tree has the homepage ticker + command-center theme. Do not treat the Pages URL as live until it returns HTTP 200.  
HEAD when last updated: `248efa2` (CarolCorp narrator MUTE/UNMUTE toggle) 2026-11-28 19:26 CST.  
Rebuild: `npm run rebuild`. Do not run `python3 scripts/load-wall.py` (it rewrites the CarolCorp wall and drops later shelves).

Mute on `/carolcorp/` Exhibit Reel narrator: **FIXED locally** (MUTE mutes + shows UNMUTE; UNMUTE plays + shows MUTE). Shared `js/intro.js` also covers UWM / BMG / McCarthy intros. GitHub Pages still 404 so the live door does not have this yet.

## Front page

| Door | Front page | Behind the URL | Do not |
|---|---|---|---|
| **Live outreach ticker** | **BUILT** (top of `/`) | Detonator clock + next-5 board. Cadence 7h from War Room. Unarmed = **ARMED: STANDBY** (amber), COMPOSING→HOLD→NEXT. Queue = public household names/cities + published agency desks. Sound muted by default. | Fake SENT/DELIVERED while unarmed. Invent emails. Arm Recruiter. |
| Donate | **LIVE** (buttons) | `/donate/` + homepage `#keep-running` + footer + FYN/fight-back prompts. PayPal forms to `factsmatter.tips@gmail.com`. Thank-you `/donate/thanks/?tier=`. | Invent hosted_button_id. Put donor emails on Pages. Claim 501(c)(3) or that PayPal KYC is done. |
| Operations | **BUILT / Pages 404** | Local `/ops/` Hunter panel **ENGINE: Crawl4AI**. GitHub Pages `/ops/` is HTTP 404 until the `askgenieai/facts-matter` repo is reachable again. Counters = telemetry. Feeds = seed sim until `data/ops/live.json` has events. Recruiter envelopes HOLD until armed. | Fake sent counts. LinkedIn scrape. Voice drops. SENT ✓ while unarmed. Arm Recruiter. Claim live ops on a 404. |
| 1 CarolCorp Enterprise | **OPEN** | 2,127 wall listings, 22 shelves, Find Your Name (35), How to Fight Back | Re-upload county / rewrite `wall.json` |
| 2 UWM | **OPEN** | `/uwm/` 25 shelves, narrated reel, PDF viewer. **6,788 files / 7.68 GB** in `files/uwm/`. Wall 6,774 listings. | Re-upload. Treat as Coming Soon. |
| 3 Rocket Mortgage | **LOADING** on home | `/rocket/` stubs + `files/rocket/closing/UWM-second-lien.pdf` | Mix into CarolCorp or UWM |
| 4 Black Mann & Graham LLP | **OPEN** (new home door) | `/uwm/bmg/` + `/uwm/bmg-national-pattern/` + `/investigators/#state-bar` | Hide inside CarolCorp |
| 5 McCarthy Holthus LLP | **OPEN** (new home door) | `/uwm/mccarthy-holthus/` + investigator packets | Hide inside UWM-only nav |
| 6 Homeowners | **OPEN** | `carolcorp/#find-your-name` and `/homeowners/find-your-name/` redirect in | A second Find Your Name wall |
| 7 Lawsuits | **OPEN** | `/lawsuits/` (NDTX 3:26-cv-03913-S, DC-26-22025, adversary UWM, adversary CarolCorp, chapter 13, Rocket) | Invent cause numbers |
| 8 Investigators | **OPEN** (new) | `/investigators/` — 9 agency panels (FBI IC3, SEC TCR, HUD OIG, CFPB, OCC, Texas AG, Collin DA, Dallas DA, State Bar) | Invent agencies. File Agency 1–9 from this page |
| 9 Press / LE | **OPEN** | `/press/` reporter packages + contact | |
| Legal / War Room / Intel / Colony / Challenge / Rights | Command deck on home | Same inner URLs as before | Soften the Guard Dog. Live-send. Auto-publish clerk PDFs |

## Evidence on disk

- **CarolCorp** `files/carolcorp/`: ~1,794 files, ~3.2 GB (county index ~2.7 GB). Pages artifact **excludes** `files/carolcorp/county/`; those PDFs are raw GitHub.
- **UWM** `files/uwm/`: 6,788 files, 7.68 GB, git-tracked, Pages artifact **excludes** `files/uwm/`; PDFs are raw GitHub. Empty folder: `transfer-of-lien`.
- **Rocket** `files/rocket/`: one PDF (`UWM-second-lien.pdf`) plus gitkeeps.

## PayPal / colony budget (2026-11-28)

- PayPal Business: **not created**. Candidate email `factsmatter.tips@gmail.com`. Operator name B&N Digital Holdings Trust / DBA Facts Matter.
- Public rules: `content/colony/budget-rules.json` (copied to `data/colony/`).
- Spend gate: `scripts/colony/budget.py`. Last known balance **$0** → paid APIs refuse and log.
- Private desk + logs: `~/WAR_ROOM/FACTS_MATTER_SECURITY/budget/` (`serve.sh`, localhost:8788). Token in `config.json`. Setup in `SETUP.md`.
- Donations are gifts. Not tax-deductible unless a 501(c)(3) determination is published.

## Colony / Contact Finder (2026-11-28)

- Hunter engine: **Crawl4AI** (stealth, async, no credits). TinyFish backup installed, **not keyed**.
- Venv: `/Users/brad/Projects/facts-matter/.venv-py312` (Python 3.12). `python3 scripts/colony/hunt.py` re-execs into it.
- 35 households, status **NOT REACHED**.
- Direct emails found by scrape: **0**.
- Named co-owners on the deed: **18**.
- Physical-mail letters generated for all 35 (print pack on this Mac only, not sent).
- Recruiter: `FACTS_MATTER_COLONY_SEND` unset. Sent = 0.
- Private cards: gitignored `content/colony/private-households.json` and `~/WAR_ROOM/FACTS_MATTER_SECURITY/colony/`.

## Contacts

- Tips / submit / unsubscribe: `factsmatter.tips@gmail.com`
- Press line in README: `Brad@salisroofing.com`
- Outreach templates still say `factsmatter.info`; canonical working URL is `https://askgenieai.github.io/facts-matter/`
- `content/site.json` `visit_webhook` is `""`
- Visitor beacon: `js/site.js` → `https://facts-matter-track.dear-pasta.workers.dev/hit`
- Admin desk (token, private): `https://facts-matter-track.dear-pasta.workers.dev/admin` — setup in `~/WAR_ROOM/FACTS_MATTER_SECURITY/track/SETUP.md`. **Claim the Cloudflare temporary account or the Worker dies in 60 minutes.**
- X / Facebook: not created. Copy in `~/WAR_ROOM/FACTS_MATTER_SECURITY/track/SOCIAL.md`.

## GitHub access (blocks Pages)

- `gh auth status`: token in keyring is invalid (`askgenieai`, API 401 Bad credentials).
- SSH deploy key `~/.ssh/github_askgenieai_ed25519` still authenticates (`Hi askgenieai/facts-matter!`).
- `git ls-remote origin` and `git push origin main`: **Repository not found**.
- Unauthenticated `https://github.com/askgenieai/facts-matter`, raw `ops/index.html`, and Pages `/` and `/ops/` : HTTP 404.
- GitHub status page: all systems operational. This is account/repo access, not a GitHub outage.
- Next: Brad run `gh auth login -h github.com` in a browser, then check whether the account was suspended, deleted, renamed, or the repo made private. After auth works, push local `main` and confirm Pages 200 with `ENGINE: Crawl4AI`.

## Keys still needed (not this session)

| Job | Secret |
|---|---|
| Colony send | `FACTS_MATTER_COLONY_SEND=1` + SendGrid or SMTP |
| Hunter emails | `HUNTER_API_KEY` / `PDL_API_KEY` / `SERPAPI_KEY` |
| TinyFish backup | `TINYFISH_API_KEY` (free at agent.tinyfish.ai) |
| PMG ntfy on Actions | `COLONY_NTFY_TOPIC` (Mac reads `~/WAR_ROOM/FACTS_MATTER_SECURITY/ntfy-topic.txt`) |
| Reddit / CourtListener | `REDDIT_CLIENT_ID`+`SECRET`, `COURTLISTENER_TOKEN` |
| Legal Team hosted LLM | Worker URL + `GROQ_API_KEY` or `XAI_API_KEY` or `OPENAI_API_KEY` (site.json legal `api.chat`) |
| Visit conversion | private `visit_webhook` (never bake ntfy into public JS). Page-load tracking is the Worker beacon, already live once Pages ships `js/site.js`. |
| Cloudflare claim | Open the claim URL in `~/WAR_ROOM/FACTS_MATTER_SECURITY/track/SETUP.md` so the Worker survives |
| Hosting mirrors | Netlify / Vercel / Wrangler login. Vercel MCP cannot create projects (403). |
| Social | Brad creates @FactsMatterAI (or @FactsMatterSite) and the Facebook Page from SOCIAL.md |
| PayPal Business | Brad KYC at paypal.com/bizsignup with tips mailbox, then hosted_button_ids + desk `set-balance` |

## Hard stops

- Do not commit `.github/workflows/mirrors.yml`.
- Do not live-send drip or Colony mail.
- Do not publish Rule 408 names on the wall (master letter, demand letter, settlement terms, what happens next, what this costs you).
- Do not name Sykes personal-harm files on the public site.
- Do not buy `factsmatter.info` by hijacking HomeGenie Cloudflare tunnels.
- Do not touch `/Users/brad/WAR_ROOM/05_DALLAS_COUNTY_DC-26-22025` from a Facts Matter session.
- SYKES_ARSENAL is CarolCorp-only; UWM stays on the Mac repo.
