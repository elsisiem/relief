# Factory proof runs - Dec 13 2026 (local, droid 1.33.0 `droid exec`, model claude-opus-5-5, Factory-native)
Timings are wall-clock on the loaded laptop; credits = `usage.factory_credits` from droid's JSON result.

| figure | step | result | time | credits |
|---|---|---|---|---|
| all 6 samples | triage droid | 6/6 as expected (clip-art -> DESCRIBE decorative; parabola, bar, cell, map, line -> MAKE) | 20-36 s each | 6k-62k |
| parabola | tracer v1 | figure.py rebuilt from y = x^2 - 4 + keypoints | 127 s | 81,134 |
| parabola | engine build + inspect v1 | **FAIL** braille_readback: title "graph y = x^2 - 4" read back as "graph y" | 12 s + 3 s | - |
| parabola | tracer v2 (reopen with evidence) | `# v2 fix: title Braille written without spaces around = and -` | 41 s | 43,571 |
| parabola | build + inspect v2 | **PASS** 6/6 (keypoints within 0.9 mm of curve) | 4 s + 3 s | - |
| parabola | evidence-check droid (effort medium) | FAIL `meaning`: intercept/vertex markers not distinct by touch on the line | 410 s | ~110k |
| cell | tracer v1 | 5 parts, keys cm/cy/mi, 3 textures | 58 s | 117,981 |
| cell | inspect v1 | **FAIL** separation: cell membrane and vacuole 2.0 mm apart (need 3.2) | 3 s | - |
| cell | tracer v2 (reopen) | `# v2 fix: vacuole moved inward ... (answers: separation)` | 39 s | 77,881 |
| cell | inspect v2 | **PASS** 6/6 | 3 s | - |
| cell | evidence-check droid (effort low) | PASS; next action for teacher: feel nucleus texture, decide on hollow mitochondria | 38 s | 88,901 |
| bar chart | tracer v1 (+2 reopens) | valid plate each time | 64-78 s | ~110k each |
| bar chart | inspect | BLOCKED fidelity (engine registration: 20% of original ink matched) | 3-5 s | - |
| bar chart | evidence-check droid | BLOCKED: "overlay_fidelity is misregistered (~0.6x, offset); bars match 12/9/5/3/2" | 64 s | - |
| full loop parabola | triage -> trace -> FAIL -> reopen -> PASS -> review | awaiting_approval | 628 s | 251,521 |

Artifacts: `parabola/`, `cell/`, `bar/` hold figure.py per version, evidence.json, previews, droid logs.

## Learned rule (teacher send-back -> skill -> later plates)
`learn.mjs --note "Never use the dots texture: my student confuses dot textures with Braille. Use lines or grid instead." --plate ws1-fig3`
appended **L1** to tactile-rules/SKILL.md (test run; the committed skill was restored to core rules only).
| plate | before | after | tracer time | credits |
|---|---|---|---|---|
| cell v3 (reopen with the send-back) | nucleus `texture="dots"` | `texture="grid"`, `# v3 fix: ... (answers: teacher send-back L1)`; inspect PASS | 24 s | 68,900 |
| island map (NEW figure, no feedback, only the skill) | forest `texture="dots"` (run before L1) | forest `texture="solid"`, header cites "no dots (L1, R4)"; inspect PASS | 120 s | 117,468 |
Files: `learned_rule/`.
