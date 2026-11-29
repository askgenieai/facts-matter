#!/usr/bin/env python3
"""Colony tick — Hunt, Contact Finder, Recruiter (no send unless armed), Builder."""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import ensure_hunter_python, load_colony_env
import build as builder
import find_contacts
import hunt
import recruit


def main() -> int:
    load_colony_env()
    ensure_hunter_python()
    load_colony_env()
    hunt.main([])
    find_contacts.main()
    recruit.main()
    builder.main()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
