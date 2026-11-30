# FACTS MATTER

Public evidence archive. Recorded instruments, court filings, and corporate records, organized by door.

Live: https://factsmatterproject.org/ (GitHub Pages custom domain; github.io still redirects)

This is a static site. GitHub Pages serves `main` from `/`.

**Every session:** read `CHANGELOG.md` and `STATUS.md` first. Append to the changelog and refresh STATUS before ending. Do not re-upload a door STATUS marks complete. UWM is already live.

## Doors

- Operations (`/ops/`) — animated command center (agents, War Room clock, DFW map)
- CarolCorp Enterprise
- United Wholesale Mortgage
- Rocket Mortgage
- Homeowners
- Filed lawsuits
- Press / Law Enforcement

Each door is a folder. New doors go on the top menu.

## Update

```bash
# Drop PDFs into files/{section}/{type}/, then:
npm run rebuild
git add -A && git commit -m "Add evidence" && git push origin main
```

See `docs/HOW_TO_UPDATE.md`.

Operated by B&N Digital Holdings Trust. Built by JobGenie AI.  
Press / law enforcement: factsmatter.tips@gmail.com  
Tips inbox (submit form): factsmatter.tips@gmail.com  
Donate: https://factsmatterproject.org/donate/

Do not publish settlement communications (master letter, demand letter, settlement terms, what happens next, what this costs you).
