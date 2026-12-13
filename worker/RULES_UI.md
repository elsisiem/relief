# Learned rules as regression tests (worker -> web)

A teacher send-back note becomes a prose rule (tactile-rules skill, as before) AND, when a machine can check it,
executable code: the `rule-compiler` droid writes `engine/rules/L<n>.py` with `def check(plate) -> (status, measured, detail)`.
The check is validated (must FAIL on the sent-back plate and PASS on a corrected copy of it), then
`relief.inspect` runs it on every new plate (check group "learned rules", id `rule_L<n>`), and the worker sweeps it
over the whole library, reopening every plate that violates it.

## Blob `relief/rules.json` (newest copy also at `relief/rules/rev/<ms>.json`) - an ARRAY, one object per rule
```jsonc
{
  "id": "L2",
  "text": "Keep all Braille at least 20 mm from the plate edge.",   // prose rule (unchanged)
  "note": "keep all braille at least 20 mm from the plate edge",   // teacher's words
  "by": "TVI", "plate": "fig2-bar-chart-foesp", "plates": ["..."], "learned": "ISO", "seen": 1,
  "checkable": true,            // false => NOT_CHECKABLE: rule stays prose-only (show that honestly)
  "validated": true,            // true => compiled code runs in the inspector + the sweep
  "status": "compiled",         // compiled | not_checkable | invalid (could not be proven -> prose-only)
  "reason": "",                 // why not_checkable / invalid
  "code_url": "https://.../relief/rules/L2.py",   // compiled check (".rejected.py" when invalid); fetch + show as code
  "compiled_at": "ISO",
  "compiler": { "session": "droid session id", "model": "claude-opus-5-5", "ms": 66000, "credits": 120000 },
  "validation": {
    "sent_back": { "status": "FAIL", "measured": "label 'y' 4.1 mm from the left edge" },
    "corrected": { "status": "PASS", "measured": "nearest label 21.0 mm from an edge" },
    "passed_on": ["rules/L2/good/build", "fig1-parabola-foesp/v1"]
  },
  "sweep": {                    // null until compiled; {pending:true} while sweeping
    "checked": 5, "passed": 3, "not_applicable": 1,
    "violated": ["fig1-parabola-foesp", "fig3-animal-cell-foesp"],   // these were reopened
    "blocked": [],
    "results": [ { "plate": "...", "v": 2, "state": "published", "status": "PASS|FAIL", "applicable": true,
                   "measured": "...", "outputs": "cached|rebuilt in Vercel Sandbox" } ],
    "scope": "library", "dry": false, "at": "ISO", "ms": 1200
  }
}
```
Rules learned before this feature have no `checkable`/`validated`/`code_url`/`sweep` (treat as prose-only).

## /rules - render per rule
- note + by + source plate (link /plate/<plate>), status badge: **compiled** / **NOT_CHECKABLE** / **prose-only (could not be proven)**.
- the compiled check code (`code_url`, Python) in a code block.
- validation line: "FAILs on the sent-back plate: <validation.sent_back.measured> - PASSes on the corrected plate: <validation.corrected.measured>".
- sweep: "re-checked <checked> library plates: <passed> passed, <violated.length> violated" + chips linking each violated plate (/trace/<id>).

## plate.json events (render on /trace)
- `rule_regression` (actor `inspector` or `intake`, `board_task` set, `data: {rule, v, measured, detail, code_url}`):
  the sweep found this plate violates a learned rule; the Board message, the lifted approval hold, the withdrawn
  approval, and each new task (trace/build/inspect/approve/publish v<N+1>) are each one `rule_regression` event.
  The plate then goes `reopened` -> tracing -> ... -> `awaiting_approval` with a new version.
- On the sent-back plate: `rule_compiling` (droid started), then `rule_compiled` (Board message; `data: {rule, status, code_url}`)
  and `rule_sweep` (Board message; `data.sweep: {checked, passed, violated}`).
- `plate.rule_regressions`: `[{rule, v, measured, t}]` - which learned rules reopened this plate.
- evidence `checks[]` may now contain `{id: "rule_L<n>", group: "learned rules", name, status, measured, detail, applicable, rule}`
  after the six standard checks (`applicable: false` = the rule does not apply to this plate; shown as PASS).
