<a href="https://relief-tawny.vercel.app"><img src="docs/relief-hero.jpg" alt="RELIEF home page in a browser, and a checked tactile plate of an animal cell on a phone" width="100%"></a>

# RELIEF

Turns worksheet figures (graphs, charts, diagrams) into raised-line tactile graphics with Braille labels for blind students. In tactile graphics, the raised surface you read by touch is called a relief.

**2nd place, Sleigh the Backlog** (Vercel x Factory hackathon, San Francisco, 13 Dec 2026). Built solo by Hatem Elsisi.

[Live app](https://relief-tawny.vercel.app) · [A checked plate](https://relief-tawny.vercel.app/plate/fig3-animal-cell-foesp) · [Its Board trace](https://relief-tawny.vercel.app/trace/fig3-animal-cell-foesp) · [Learned rules](https://relief-tawny.vercel.app/rules) · [Deck](https://relief-deck.vercel.app) · [Video (2:59)](https://50bawukqdsjy6onp.public.blob.vercel-storage.com/relief/submission/relief.mp4)

## Who it is for

Teachers of visually impaired students and braille transcribers. Every graph, chart and diagram on a worksheet has to become a tactile graphic, and today that is done by hand (collage, swell paper, Illustrator, embosser). That takes about 30 minutes to 3 hours per figure (our estimate), so figures arrive days late or are marked "omitted".

## How it works

Each figure gets 7 linked tasks on Vercel Board: triage, trace, braille, build, inspect, approve, publish.

**Factory droids draw and review**

- Triage droid: decides MAKE or DESCRIBE per figure.
- Tracer droid (headless, `droid exec`): writes `figure.py` in a small plate DSL. It rebuilds meaning, e.g. `y = x^2 - 4` from the equation, not from pixels.
- Evidence-check droid: reviews each plate blind to the tracer's reasoning.
- `tactile-rules` skill: each teacher send-back becomes a learned rule later runs must obey. A rule-compiler droid turns measurable rules into checks.

**Vercel tracks, builds, stores and hosts**

- Board: a failed inspection reopens the work automatically. The approve task is blocked for a person.
- Sandbox: builds each plate in 2.7 to 3.9 s into a swell-paper PDF, a 3D-printable STL and a Grade 1 UEB Braille key, then runs the checks on the mesh.
- Blob: every version and its evidence.
- Next.js app: review page, a public `/trace` page per plate, and the library.

**The 6 measured checks**

1. Braille read back from the heightmap
2. ADA 703.3 dot geometry (base 1.56 to 1.59 mm, height 0.74 mm)
3. 3.2 mm feature separation
4. Fingertip-resolution feature count
5. Fidelity against the original figure
6. Watertight, printable mesh

Plus one compiled check per learned rule. A person still decides: no plate is published until the teacher approves it.

## Results

- Parabola from an OpenStax page: intake to checked plate in 3 min 22 s (plate.json timestamps).
- Animal cell: v1 failed the fingertip check (5 felt, 6 expected), the Board reopened the trace, v2 passed 6/6. 6 min 47 s including the automatic fail and fix.
- Bar chart: the teacher note "Give each bar a different texture" became rule L1. The compiled L1 check fails v2 and passes v3.
- By hand: about 1.5 hours per figure (estimate).

## Limits

- Grade 1 (uncontracted) UEB Braille only.
- Nothing has been printed or tested by a teacher or student yet. So far the approvals and send-backs were made by me, acting as the teacher.
- Print weight and time, and hand-work times, are estimates.
- Figure classes so far: function graphs, bar and line charts, simple labelled diagrams, and one simple map. Anything else is described in words or blocked for a person.

## Repository layout

| Path | What it is |
| --- | --- |
| `engine/` | Python plate engine: plate DSL, PDF / STL / Braille build, and the inspector checks |
| `factory/` | Droid runners (triage, tracer, evidence check), the learn loop, rules and sample worksheets |
| `worker/` | Board worker: intake, task linking, approve, rule handling |
| `web/` | Next.js app: review page, trace page, rules, library |
| `runs/` | Recorded runs |
