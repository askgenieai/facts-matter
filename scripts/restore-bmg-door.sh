#!/bin/bash
# One-click restore of /uwm/bmg/ (source was never deleted).
# Does not commit or push. After this: git add, GPG commit, git push origin main.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

python3 - <<'PY'
from pathlib import Path
p = Path("content/site.json")
text = p.read_text()
old = '{ "id": "bmg", "href": "uwm/bmg/", "label": "Black Mann & Graham", "offline": true }'
new = '{ "id": "bmg", "href": "uwm/bmg/", "label": "Black Mann & Graham" }'
if old not in text:
    raise SystemExit("site.json bmg offline flag not found — already live?")
p.write_text(text.replace(old, new, 1))
print("site.json: bmg offline flag removed")
PY

python3 - <<'PY'
from pathlib import Path
p = Path(".github/workflows/pages.yml")
text = p.read_text()
old = "            --exclude 'uwm/bmg/' \\\n            --exclude 'bmg/' \\\n"
if old not in text:
    raise SystemExit("pages.yml BMG excludes not found — already live?")
p.write_text(text.replace(old, "", 1))
print("pages.yml: uwm/bmg/ and bmg/ excludes removed")
PY

npm run build
echo "Restore built. Overlay-checkout telemetry, keep filtered-off files, then commit and push."
echo "Do not git-rm uwm/bmg/ or files/uwm/bmg/."
