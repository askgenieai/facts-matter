# How to update FACTS MATTER

The live site is generated from `content/` plus PDFs in `files/`.

**Session handoff:** read `/CHANGELOG.md` and `/STATUS.md` before any load or rebuild. UWM and CarolCorp are already published. Do not run `load-wall.py` after later shelves exist.

## Add a new door (section)

1. Open `content/site.json`.
2. Append a nav item:

       { "id": "new-id", "href": "new-id/", "label": "New Door" }

3. Open `scripts/build.mjs` and add a matching `add(...)` page (copy an existing placeholder door).
4. Create `files/new-id/` with type subfolders and a `.gitkeep`.
5. Run `npm run build`.
6. Commit and push `main`. GitHub Pages publishes https://askgenieai.github.io/facts-matter/

## Add documents

1. Copy PDFs into the matching `files/{section}/{type}/` folder. Copy, do not move originals.
2. Run `npm run rebuild`.
3. Push.

Hundreds of files are fine. Keep each PDF under GitHub’s 100 MB file cap. A later pass can move bulk evidence to object storage if the repo grows past Pages’ comfort zone.

CarolCorp wall: remaining backup files go on with `python3 scripts/load-rest.py`, then `npm run rebuild`. Do not run `load-wall.py` after that — it rewrites the wall and drops later shelves.

Homeowner folders: `python3 scripts/load-homeowner-folders.py` groups the same wall PDFs by property into `content/homeowners.json`. Then `npm run rebuild`. No second copy of the files.

## Search

`search-index.json` is rebuilt on every `npm run rebuild`. Search matches names, instrument numbers, case numbers, and document labels.

## Local preview

    python3 -m http.server 4173

Open http://127.0.0.1:4173/

The site-wide disclaimer lives in `content/site.json` (`disclaimer_footer`, `banner`, `tips`). The builder puts the full footer on every page and a one-line source banner on door pages.

## Donations

Public donate page: `/donate/`. Thank-you: `/donate/thanks/?tier=5`. Homepage section sits under the doors (`#keep-running`). Footer Donate on every page. Find Your Name and How to Fight Back each have a prompt.

PayPal business email is `factsmatter.tips@gmail.com` until Brad finishes Business KYC. Hosted button IDs go in `content/donate.json` → `paypal.hosted_button_ids`. Do not invent a hosted_button_id. Donations are gifts to B&N Digital Holdings Trust. They are not tax-deductible unless a 501(c)(3) determination is published.

Colony spend rules: `content/colony/budget-rules.json`. Agents call `scripts/colony/budget.py` `authorize()` before Hunter.io, SendGrid, Twilio, or Places. Transaction and donation logs live in `~/WAR_ROOM/FACTS_MATTER_SECURITY/budget/` — never on GitHub Pages. Open the desk with that folder’s `serve.sh` (localhost:8788).

## Operations floor

Animated command center at `/ops/` plus a homepage teaser. CSS/SVG/JS agents (Hunter, Recruiter, Builder, Guard Dog, Intelligence, Legal Team), central War Room countdown, DFW map of the 35 public properties. The Hunter panel shows **ENGINE: Crawl4AI**. Counters bind to `data/colony/public.json`, war-room, outreach, intelligence, and challenges. Scan/compose lines draw from `data/ops/seed.json` (public homeowners, entities, agencies, instruments, map points). If `data/ops/live.json` has events, those replace the simulation. Recruiter envelopes go to the HOLD tray until the mailbox is armed. Do not fake sent counts, LinkedIn hits, or voice drops. Recruiter stays unarmed until `FACTS_MATTER_COLONY_SEND=1`. Hunter rotation: `content/colony/hunt-targets.json`. Install: `.venv-py312` with `pip install -r scripts/colony/requirements.txt` then `crawl4ai-setup`.

## Public-records desk

Six agents on the homepage notify published press offices and complaint units about records already on this site.

- Data: `content/outreach/`
- Runner: `.venv/bin/python scripts/outreach/tick.py --scan --compose`
- Daily brief PDF: `/Users/brad/WAR_ROOM/FACTS_MATTER_BRIEFS/` (add `--brief`)
- Send: copy `outreach-secrets.example.json` to `.outreach-secrets.json` (gitignored) with a Facts Matter mailbox app password, then `--send`. GitHub secrets `SMTP_TIPS_HOST` / `USER` / `PASS` / `EMAIL` do the same on the two-hour Action.
- Rotate only among Facts Matter mailboxes listed in `content/outreach/senders.json`. Do not auto-create accounts. Do not use a personal mailbox.
- LinkedIn is not scraped. Role inboxes only (press, media, tips, oig, complaints).
- Cadence: one send per agent every 8 hours once a mailbox is configured (18 notices a day across six agents).
- To rotate senders, add another Facts Matter mailbox to `content/outreach/senders.json` (Gmail app password or Proton SMTP). The desk does not register accounts by itself.

