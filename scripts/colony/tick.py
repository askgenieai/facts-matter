#!/usr/bin/env python3
"""Colony tick — Hunt, then Recruiter (no send unless armed), then Builder verify."""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build as builder
import hunt
import recruit


def main() -> int:
    hunt.main()
    recruit.main()
    builder.main()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
