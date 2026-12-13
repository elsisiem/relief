# Worker <-> web API (lane ORCH -> lane WEB)

Decision: the web app NEVER calls Board directly. A deployment writes to the Board as the *project*, which does not
own the tasks (they are owned by the owner's login, written as profiles intake/triage/tracer/transcriber/builder/
inspector/tvi/publisher). So the web writes a request blob; the worker (running under the owner's `vercel login`)
polls every ~4 s and performs the Board actions as profile `tvi`. No RELIEF_WORKER_URL / BOARD_TOKEN needed.

## Requests (already matches web/lib/inbox.ts `enqueue`)
Write `relief/inbox/<kind>-<ts>-<rid>.json` (public, no random suffix) with `{id, kind, t, ...payload}`:
- `approve`  `{plateId, v?, note?, by?}`  -> worker: unblock gate task, `tvi` claims + completes it ("Approved by ..."),
  plate.state `approved`; the publish task becomes ready, publisher completes it -> `published`.
- `sendback` `{plateId, v?, note, by?}`   -> worker: unblock, `tvi` claims + FAILS the gate task with the note,
  runs `factory/learn.mjs --note` (rule appended to .factory/skills/tactile-rules/SKILL.md, mirrored to
  `relief/rules.json`), creates `trace vN+1 -> build vN+1 -> inspect vN+1` tasks, REOPENS the approve task and
  re-points its needs at the new inspect. plate.state `sent_back` -> `reopened` -> `tracing` ... -> `awaiting_approval`.
- `intake`   `{sample:true}` -> worksheet-1; or `{file_url, filename, content_type, title}` (image = one figure,
  PDF = page 1 as one figure). Creates the worksheet + plates + Board plan exactly like `worker/intake.mjs`.
The worker deletes each request blob once handled. `worker/approve.mjs approve|sendback <plateId> --note ..` does
the same from a terminal (writes `relief/requests/...json`).

Only act when `plate.state === "awaiting_approval"` and `plate.board.gate` is set. Otherwise the worker ignores it.

## plate.json fields the worker writes (beyond CONTRACT.md)
- `state`: queued | tracing | building | inspecting | reopened | awaiting_approval | approved | sent_back | described | published
- `board`: `{plan, channel, tasks:{triage,trace,braille,build,inspect,approve,publish}, history:[{step,v,id,cause,t}], gate}`
  - `tasks.inspect` is replaced by the newest inspect task after a teacher send-back; re-trace tasks are in `history`.
  - `gate`: `{step:"approve"|"inspect"|"triage", id, kind:"approval"|"needs_input"}` = the Board task currently
    blocked for the teacher. `step:"inspect"` means checks still FAIL after 2 re-traces (`needs_human` says why);
    approving it is a teacher override. `step:"triage"` = triage droid asked a question (`ask`).
- `loops` (inspect FAIL re-traces so far, max 2), `needs_human`, `ask`, `triage` (droid JSON + droid meta),
  `description` (DIAGRAM-style, doubles as alt text), `approved {by,note,t,v}`, `sent_back [{by,note,v,t,rule}]`,
  `published` (ISO time), `trace_url`.
- `versions[]`: `{v, figure_py_url, pdf_url, stl_url, preview_url, fingertip_url, braille_url, braille_key_url,
  trace:{droid:{session,model,ms,usage}, cause:"first"|"inspect_fail"|"teacher_sendback"}, diff:{added,removed,sample_added,sample_removed},
  build:{where:"sandbox"|"local", sandbox, ms, code}, build_error?, evidence:{verdict, engine_verdict, checks[{...,image_url}],
  summary, feedback_for_tracer, review:{verdict, checks, ..., droid}, evidence_url, review_url, overlays[], where}}`
- `events[]`: `{t, actor, type, text, board_task?, data?}`; actor is the Board profile (intake, triage, tracer,
  transcriber, builder, inspector, tvi, publisher, factory). types: intake, task_created, claimed, message,
  artifact, evidence, completed, failed, reopened, blocked, unblocked, approved, sent_back, canceled, rule_learned,
  published, note. `data.message` = Board reply id; `board_task` = Board task (thread root) id `msg_...`.

## Board inspection for the owner
`npx @vercel/board inspect` (owner's login) shows channel `relief/<wsId>`; every task id in plate.json is a thread root there.
