# Facts Matter departments — what is live vs what needs a key

Evidence wall, Find Your Name, and the 22 shelves were not rebuilt. New departments sit beside them.

## Live after this deploy (no key)

- Legal Team page and on-site specialist engine (Analyst, Complaint Drafter, Letter Writer, Advisor, Investigator)
- Challenge box on the front page and `/challenge/`
- War Room page: countdown, queue, four escalation tiers, activity log, pace
- Intelligence page: last-scan line and feed
- Know Your Rights (11 plain-English articles)
- New disclaimers, badge, and footer on every page
- GitHub Actions: `drip.yml` every 2 hours, `intelligence.yml` every 6 hours, `colony.yml` every 6 hours (public counts only)
- Colony pages at `/colony/`, `/colony/intake/`, `/colony/desk/` — see `docs/COLONY.md`

The Legal Team answers from recorded instruments even without an API key. The War Room clock runs even before mail is keyed.

## Needs a key / account to turn on

| Job | Secret / account | What it does |
|---|---|---|
| Smarter Legal Team / Facts Matter AI | Mac Big Pickle proxy (`scripts/assistant/start-big-pickle.sh`) | Free `opencode/big-pickle` via OpenCode serve + `/chat` proxy. Public URL goes in `content/legal-team.json` → `api.chat`. Keyword engine is the fallback when the Mac is down. Hosted Worker still needs `OPENCODE_API_KEY` (or Groq/xAI) after `wrangler login` — free Big Pickle is OpenCode-client only. |
| Public challenge log that survives refresh | Cloudflare Worker KV binding `CHALLENGES` | Same worker, `POST /challenge`. |
| War Room actually sending mail | `SENDGRID_API_KEY` + `SENDGRID_FROM`, or existing SMTP secrets | `scripts/drip/tick.py` sends only when `FACTS_MATTER_DRIP_SEND=1` (the Action sets this when a key is present). |
| Contact list with real inboxes | GitHub secret `DRIP_CONTACTS_JSON` or gitignored `content/war-room/private-contacts.json` | Copy `content/war-room/contacts.example.json`. Household inboxes stay off the public repo. Operation `operation[]` list is the CC randomizer. |
| Intelligence first scan | none required | Action uses Google News RSS, Wayback CDX, CourtListener. County-clerk HTML login walls are not scraped. New PDFs are staged in `feed.inbox` — drop the file into `files/` and rebuild to put it on the wall. |

## Admin for addresses

1. Copy `content/war-room/contacts.example.json` to `content/war-room/private-contacts.json` (gitignored).
2. Or paste the JSON into GitHub secret `DRIP_CONTACTS_JSON`.
3. Empty emails are skipped. `REPLACE_ME` is skipped.
4. The example file is never used as a live send list.

## Worker deploy (when Cloudflare login is on this Mac)

```
cd hosting
npx wrangler deploy
npx wrangler secret put GROQ_API_KEY
```

Then set `content/legal-team.json` `api.chat` to `https://facts-matter-legal.<account>.workers.dev/chat` and rebuild.

Optional: `npx wrangler secret put OPENCODE_API_KEY` (model `big-pickle`; HTTP free-tier 429s — live $0 path is the Mac proxy), `XAI_API_KEY` (model `grok-4.7`) or `OPENAI_API_KEY`.
