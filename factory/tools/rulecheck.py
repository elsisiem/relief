#!/usr/bin/env python3
"""Run ONE compiled learned rule against plate build-output dirs.
   PYTHONPATH=engine python3 factory/tools/rulecheck.py engine/rules/L2.py DIR [DIR ...]
Prints a JSON list [{dir, status, measured, detail, applicable}] (uses relief.inspect.run_rule, the same code path the
inspector runs as the "learned rules" check group)."""
import json
import os
import sys

from relief.inspect import run_rule

rule, dirs = sys.argv[1], sys.argv[2:]
out = []
for d in dirs:
    if not os.path.exists(os.path.join(d, "build.json")):
        out.append({"dir": d, "status": "MISSING", "measured": "no build outputs", "detail": "", "applicable": False})
        continue
    c = run_rule(rule, d)
    out.append({"dir": d, **{k: c[k] for k in ("status", "measured", "detail", "applicable")}})
print(json.dumps(out))
