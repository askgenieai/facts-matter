# Evidence file drop

Each top-level folder is a site door. Inside, files are grouped by type.

Drop PDFs here, then run:

    npm run rebuild

from the repo root. The indexer writes `search-index.json` and the builder prints a download row for every file.

## Skip list (never publish)

Do not put these in `files/`:

- MASTER_LETTER
- demand letter
- SETTLEMENT_TERMS
- WHAT_HAPPENS_NEXT
- WHAT_THIS_COSTS_YOU
- LETTER_TO_ALL
- any settlement offer or negotiation

The indexer also skips those names if they appear.

## Labels

Clear names. Prefer:

    2024-Dallas-202400198093-PMG-self-dealing-assignment.pdf

not scanner IDs. Optional labels live in `content/documents.json`.
