#!/bin/bash
set -euo pipefail
cd /Users/brad/Projects/facts-matter
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
export CRAWL4AI_NO_CLOUD_NOTICE=1
exec /Users/brad/Projects/facts-matter/.venv-py312/bin/python \
  /Users/brad/Projects/facts-matter/scripts/colony/ops-brain.py --once
