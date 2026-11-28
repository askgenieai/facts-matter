# How to update FACTS MATTER

The live site is generated from `content/` plus PDFs in `files/`.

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

CarolCorp wall + Find Your Name: copy public-record PDFs from `SYKES_ARSENAL_BACKUP` with `python3 scripts/load-wall.py`, then `npm run rebuild`. That script skips Rule 408 names and does not dump the full county tree.

## Search

`search-index.json` is rebuilt on every `npm run rebuild`. Search matches names, instrument numbers, case numbers, and document labels.

## Local preview

    python3 -m http.server 4173

Open http://127.0.0.1:4173/
