// Sample data in the exact contract shapes (CONTRACT.md → Storage). Used only until the
// factory has written real plates to Vercel Blob; the UI labels it "Sample data".
import type { Plate, Rule, Worksheet, Evidence, PlateEvent, Version } from "@/lib/types";
import { toBraille } from "@/lib/braille";

const B = "/fixtures/plates";
const day = "2026-12-13T";
const at = (hms: string) => `${day}${hms}-08:00`;

const version = (id: string, v: number, evidence: Evidence | null, extra: Partial<Version> = {}): Version => ({
  v,
  figure_py_url: `${B}/${id}/v${v}/figure.py`,
  pdf_url: `${B}/${id}/v${v}/plate.pdf`,
  stl_url: `${B}/${id}/v${v}/plate.stl`,
  preview_url: `${B}/${id}/v${v}/preview.svg`,
  fingertip_url: `${B}/${id}/v${v}/fingertip.svg`,
  evidence,
  ...extra,
});

export const FIGURE_PY: Record<string, string> = {
  [`${B}/cell-p1f1/v1/figure.py`]: `from relief import Plate

def build(p: Plate):
    p.meta(title="Parts of an animal cell", kind="diagram", source="worksheet p1 fig 1")
    p.line(ellipse((88, 88), 76, 64), width=1.8)            # cell membrane
    p.area(circle((62, 88), 23), texture="dots")            # nucleus
    p.area(ellipse((128, 118), 14, 6.5), texture="solid")   # mitochondrion A
    p.area(ellipse((128, 103.6), 14, 6.5), texture="solid") # mitochondrion B
    p.area(circle((118, 58), 13), texture="lines")          # vacuole
    p.label("nucleus", at=(176, 146), leader_to=(96, 98))
    p.label("membrane", at=(176, 116), leader_to=(170, 72))
    p.label("mt", at=(176, 86), leader_to=(153, 106))
    p.label("vacuole", at=(176, 44), leader_to=(136, 56))
    p.expect(features=5)
`,
  [`${B}/cell-p1f1/v2/figure.py`]: `from relief import Plate

def build(p: Plate):
    p.meta(title="Parts of an animal cell", kind="diagram", source="worksheet p1 fig 1")
    p.line(ellipse((88, 88), 76, 64), width=1.8)            # cell membrane
    p.area(circle((62, 88), 23), texture="dots")            # nucleus
    p.area(ellipse((128, 118), 14, 6.5), texture="solid")   # mitochondrion A
    # inspector: A and B were 1.4 mm apart (< 3.2 mm) and read as one shape.
    # moved B down 8.2 mm; gap is now 9.6 mm
    p.area(ellipse((128, 95.4), 14, 6.5), texture="solid")  # mitochondrion B
    p.area(circle((118, 58), 13), texture="lines")          # vacuole
    p.label("nucleus", at=(176, 146), leader_to=(96, 98))
    p.label("membrane", at=(176, 116), leader_to=(170, 72))
    p.label("mt", at=(176, 86), leader_to=(153, 106))
    p.label("vacuole", at=(176, 44), leader_to=(136, 56))
    p.expect(features=5)
`,
  [`${B}/parabola-p1f2/v1/figure.py`]: `from relief import Plate

def build(p: Plate):
    p.meta(title="Parabola y = x^2 - 4", kind="graph", source="worksheet p1 fig 2")
    p.axes(x=(-4, 4), y=(-5, 12), box=(24, 18, 164, 162), ticks=1)
    p.curve(lambda x: x * x - 4, x=(-4, 4))
    p.point((-2, 0), r=2.2); p.point((2, 0), r=2.2); p.point((0, -4), r=2.2)
    p.label("y = x^2 - 4", at=(176, 150))
    p.label("x", at=(158, 44)); p.label("y", at=(99, 160))
    p.label("-2", at=(51, 44)); p.label("2", at=(125, 44))
    p.expect(features=6)
`,
  [`${B}/bars-p2f1/v1/figure.py`]: `from relief import Plate

RAIN = [("j", 42), ("f", 35), ("m", 58), ("a", 71), ("m", 49)]

def build(p: Plate):
    p.meta(title="Rainfall by month", kind="chart", source="worksheet p2 fig 1")
    p.line([(28, 160), (28, 34), (176, 34)], width=1.2)
    for i, (key, mm) in enumerate(RAIN):
        x = 34 + i * 28
        p.area(rect(x, 34, 16, mm * 1.6), texture="dots" if i % 2 == 0 else "lines")
        p.label(key, at=(x + 5, 29)); p.label(str(mm), at=(x - 1, 45 + mm * 1.6))
    p.label("rain mm", at=(186, 150))
    p.expect(features=5)
`,
  [`${B}/trip-p2f2/v1/figure.py`]: `from relief import Plate

def build(p: Plate):
    p.meta(title="A bicycle trip", kind="graph", source="worksheet p2 fig 2")
    p.axes(x=(0, 8), y=(0, 8), box=(30, 30, 170, 160), ticks=1)
    p.line([(0, 0), (2, 3), (4, 3), (6, 7), (8, 7.5)], width=2)
    p.label("time", at=(150, 22)); p.label("km", at=(12, 166))
    p.expect(features=5)
`,
};

const lab = (text: string, x: number, y: number, braille?: string) => ({
  text,
  braille: braille ?? toBraille(text),
  at: [x, y] as [number, number],
  readback: text,
  match: true,
});
const cellLabels = [lab("nucleus", 176, 146), lab("membrane", 176, 116), lab("mt", 176, 86), lab("vacuole", 176, 44)];

const ev = (t: string, actor: string, type: string, text: string, board_task?: string, data?: Record<string, unknown>): PlateEvent => ({
  t: at(t),
  actor,
  type,
  text,
  ...(board_task ? { board_task } : {}),
  ...(data ? { data } : {}),
});

const cellV1: Evidence = {
  verdict: "FAIL",
  summary: "2 of 6 checks failed: two mitochondria are 1.4 mm apart and read as one shape under a fingertip.",
  feedback_for_tracer:
    "Mitochondrion A and B are 1.4 mm apart (minimum 3.2 mm). At fingertip resolution they merge into one blob: 4 features found, 5 expected. Move B at least 2 mm further from A, keeping both inside the membrane.",
  checks: [
    { id: "braille_readback", name: "Braille read back from the mesh", status: "PASS", measured: "4 of 4 labels match: nucleus, membrane, mt, vacuole", rule: "UEB Grade 1 · dots in the mesh → cells → back-translated", image: "overlay_braille.svg" },
    { id: "dot_geometry", name: "Braille dot geometry", status: "PASS", measured: "base 1.50 mm · height 0.70 mm · pitch 2.50 mm · cell 6.20 mm", rule: "ADA 703.3.1 (base 1.5–1.6, height 0.6–0.9, pitch 2.3–2.5, cell 6.1–7.6 mm)" },
    { id: "separation", name: "Separation between raised features", status: "FAIL", measured: "minimum gap 1.4 mm (mitochondrion A ↔ B)", rule: "BANA Tactile Graphics 2022 §3.5 · ≥ 3.2 mm (1/8 in)", image: "overlay_separation.svg" },
    { id: "fingertip", name: "Fingertip-resolution view", status: "FAIL", measured: "4 features found, 5 expected · 3 textures", rule: "features countable at ~2.5 mm two-point threshold · ≤ 5 textures", image: "overlay_fingertip.svg" },
    { id: "fidelity", name: "Fidelity to the original", status: "PASS", measured: "outline overlap 96% · largest offset 0.8 mm", rule: "traced outlines within 1 mm at plate scale" },
    { id: "printable", name: "Printable", status: "PASS", measured: "watertight · 250 × 180 × 2.6 mm · 41 g · 2 h 10 min", rule: "manifold mesh · fits 256 mm bed" },
  ],
};
const cellV2: Evidence = {
  verdict: "PASS",
  summary: "6 of 6 checks passed. Closest raised features are 4.1 mm apart; 5 of 5 features distinct at fingertip resolution.",
  checks: [
    { id: "braille_readback", name: "Braille read back from the mesh", status: "PASS", measured: "4 of 4 labels match: nucleus, membrane, mt, vacuole", rule: "UEB Grade 1 · dots in the mesh → cells → back-translated", image: "overlay_braille.svg" },
    { id: "dot_geometry", name: "Braille dot geometry", status: "PASS", measured: "base 1.50 mm · height 0.70 mm · pitch 2.50 mm · cell 6.20 mm", rule: "ADA 703.3.1 (base 1.5–1.6, height 0.6–0.9, pitch 2.3–2.5, cell 6.1–7.6 mm)" },
    { id: "separation", name: "Separation between raised features", status: "PASS", measured: "minimum gap 4.1 mm (leader ↔ vacuole) · A ↔ B now 9.6 mm", rule: "BANA Tactile Graphics 2022 §3.5 · ≥ 3.2 mm (1/8 in)", image: "overlay_separation.svg" },
    { id: "fingertip", name: "Fingertip-resolution view", status: "PASS", measured: "5 features found, 5 expected · 3 textures", rule: "features countable at ~2.5 mm two-point threshold · ≤ 5 textures", image: "overlay_fingertip.svg" },
    { id: "fidelity", name: "Fidelity to the original", status: "PASS", measured: "outline overlap 93% · one shape moved 8.2 mm on purpose (noted on the plate key)", rule: "traced outlines within 1 mm at plate scale, except documented moves", image: "overlay_fidelity.svg" },
    { id: "printable", name: "Printable", status: "PASS", measured: "watertight · 250 × 180 × 2.6 mm · 41 g · 2 h 10 min", rule: "manifold mesh · fits 256 mm bed" },
  ],
};
const graphEvidence = (minGap: string, features: string, fidelity: string, labels: string): Evidence => ({
  verdict: "PASS",
  summary: "6 of 6 checks passed.",
  checks: [
    { id: "braille_readback", name: "Braille read back from the mesh", status: "PASS", measured: labels, rule: "UEB Grade 1 · dots in the mesh → cells → back-translated", image: "overlay_braille.svg" },
    { id: "dot_geometry", name: "Braille dot geometry", status: "PASS", measured: "base 1.50 mm · height 0.70 mm · pitch 2.50 mm · cell 6.20 mm", rule: "ADA 703.3.1 (base 1.5–1.6, height 0.6–0.9, pitch 2.3–2.5, cell 6.1–7.6 mm)" },
    { id: "separation", name: "Separation between raised features", status: "PASS", measured: minGap, rule: "BANA Tactile Graphics 2022 §3.5 · ≥ 3.2 mm (1/8 in)", image: "overlay_separation.svg" },
    { id: "fingertip", name: "Fingertip-resolution view", status: "PASS", measured: features, rule: "features countable at ~2.5 mm two-point threshold · ≤ 5 textures", image: "overlay_fingertip.svg" },
    { id: "fidelity", name: "Fidelity to the original", status: "PASS", measured: fidelity, rule: "intercepts and vertices within 1 mm at plate scale", image: "overlay_fidelity.svg" },
    { id: "printable", name: "Printable", status: "PASS", measured: "watertight · 250 × 180 × 2.4 mm · 38 g · 1 h 55 min", rule: "manifold mesh · fits 256 mm bed" },
  ],
});

const board = (n: number) => ({
  plan: "pln_ws7bio04",
  tasks: {
    triage: `tsk_${n}01`, trace: `tsk_${n}02`, braille: `tsk_${n}03`, build: `tsk_${n}04`,
    inspect: `tsk_${n}05`, approve: `tsk_${n}06`, publish: `tsk_${n}07`,
  },
});

export const fixturePlates: Plate[] = [
  {
    id: "cell-p1f1",
    wsId: "ws-bio7-ch4",
    title: "Parts of an animal cell",
    kind: "diagram",
    state: "awaiting_approval",
    board: board(1),
    versions: [
      version("cell-p1f1", 1, cellV1, { labels: cellLabels, created: at("14:03:41") }),
      version("cell-p1f1", 2, cellV2, { labels: cellLabels, created: at("14:06:02") }),
    ],
    events: [
      ev("14:01:12", "intake", "created", "Worksheet “Biology 7 · Chapter 4 review” received. 3 figures found; plan created with 7 linked tasks per figure.", undefined, { plan: "pln_ws7bio04" }),
      ev("14:01:20", "triage", "claim", "Claimed triage.", "tsk_101"),
      ev("14:01:44", "triage", "decision", "MAKE. A labelled diagram with 5 distinct parts; the spatial layout is the content, so it should be felt, not described.", "tsk_101", { model: "anthropic/claude-sonnet-4.5", cost_usd: 0.011 }),
      ev("14:01:46", "tracer", "claim", "Claimed trace.", "tsk_102"),
      ev("14:01:47", "transcriber", "claim", "Claimed braille.", "tsk_103"),
      ev("14:02:31", "transcriber", "artifact", "4 labels transcribed to UEB. “mitochondria” (12 cells) is too long for the plate: replaced with key “mt” and added to the key page.", "tsk_103", { labels: 4 }),
      ev("14:03:05", "tracer", "artifact", "Wrote figure.py v1: membrane, nucleus (dots), 2 mitochondria (solid), vacuole (lines), 4 label anchors.", "tsk_102", { model: "droid · tracer", cost_usd: 0.042, v: 1 }),
      ev("14:03:06", "tracer", "handoff", "Handed off to builder and inspector. The inspector does not see the tracer’s reasoning, only the files.", "tsk_102", { to: "inspector" }),
      ev("14:03:08", "builder", "claim", "Claimed build (needs trace + braille: both done).", "tsk_104"),
      ev("14:03:41", "builder", "artifact", "Built v1 in Vercel Sandbox: heightmap → plate.stl, plate.pdf (1:1 swell paper), key.brf, previews. No model involved.", "tsk_104", { v: 1, sandbox_s: 31 }),
      ev("14:03:43", "inspector", "claim", "Claimed inspect.", "tsk_105"),
      ev("14:04:19", "inspector", "evidence", "FAIL. 4 of 6 checks passed. Separation: mitochondrion A ↔ B gap 1.4 mm (rule ≥ 3.2 mm). Fingertip view: 4 features found, 5 expected.", "tsk_105", { verdict: "FAIL", v: 1, passed: 4, total: 6 }),
      ev("14:04:21", "inspector", "reopen", "Reopened trace. Reason: two mitochondria are 1.4 mm apart and read as one shape under a fingertip. Move B at least 2 mm further from A.", "tsk_102", { loop: 1, overlay: `${B}/cell-p1f1/v1/overlay_separation.svg`, reason: "separation 1.4 mm < 3.2 mm" }),
      ev("14:04:25", "tracer", "claim", "Reclaimed trace (loop 1 of 2).", "tsk_102"),
      ev("14:05:20", "tracer", "artifact", "Wrote figure.py v2: moved mitochondrion B down 8.2 mm; 3 lines changed.", "tsk_102", { model: "droid · tracer", cost_usd: 0.038, v: 2 }),
      ev("14:06:02", "builder", "artifact", "Built v2 in Vercel Sandbox.", "tsk_104", { v: 2, sandbox_s: 29 }),
      ev("14:06:40", "inspector", "evidence", "PASS. 6 of 6 checks passed. Closest features 4.1 mm apart; 5 of 5 features distinct at fingertip resolution; Braille read back matches all 4 labels.", "tsk_105", { verdict: "PASS", v: 2, passed: 6, total: 6 }),
      ev("14:06:42", "inspector", "block", "Blocked for approval. Waiting for the teacher to review v2.", "tsk_106", { kind: "approval", for: "tvi" }),
    ],
  },
  {
    id: "parabola-p1f2",
    wsId: "ws-bio7-ch4",
    title: "Parabola y = x² − 4",
    kind: "graph",
    state: "published",
    board: board(2),
    versions: [
      version("parabola-p1f2", 1, graphEvidence("closest pair 4.6 mm (label x ↔ axis)", "6 features found, 6 expected · 0 textures", "x-intercepts Δ0.2 mm · vertex Δ0.3 mm", "5 of 5 labels match, incl. y = x^2 − 4"), {
        created: at("14:03:02"),
        labels: [lab("y = x^2 − 4", 176, 150, "⠽ ⠐⠶ ⠭⠔⠼⠃ ⠐⠤ ⠼⠙"), lab("x", 158, 44), lab("y", 99, 160), lab("-2", 51, 44), lab("2", 125, 44)],
      }),
    ],
    events: [
      ev("14:01:12", "intake", "created", "Worksheet “Biology 7 · Chapter 4 review” received. 3 figures found.", undefined, { plan: "pln_ws7bio04" }),
      ev("14:01:22", "triage", "claim", "Claimed triage.", "tsk_201"),
      ev("14:01:40", "triage", "decision", "MAKE. A function graph: rebuild it from its equation, not from pixels.", "tsk_201", { model: "anthropic/claude-sonnet-4.5", cost_usd: 0.009 }),
      ev("14:01:42", "tracer", "claim", "Claimed trace.", "tsk_202"),
      ev("14:01:43", "transcriber", "claim", "Claimed braille.", "tsk_203"),
      ev("14:02:10", "transcriber", "artifact", "5 labels transcribed to UEB, including the equation.", "tsk_203"),
      ev("14:02:28", "tracer", "artifact", "Wrote figure.py v1: reconstructed as y = x² − 4 on axes −4…4, −5…12; intercepts and vertex marked.", "tsk_202", { model: "droid · tracer", cost_usd: 0.031, v: 1 }),
      ev("14:02:29", "tracer", "handoff", "Handed off to builder and inspector.", "tsk_202", { to: "inspector" }),
      ev("14:03:02", "builder", "artifact", "Built v1 in Vercel Sandbox.", "tsk_204", { v: 1, sandbox_s: 27 }),
      ev("14:03:05", "inspector", "claim", "Claimed inspect.", "tsk_205"),
      ev("14:03:38", "inspector", "evidence", "PASS. 6 of 6 checks passed. Intercepts within 0.2 mm, vertex within 0.3 mm.", "tsk_205", { verdict: "PASS", v: 1, passed: 6, total: 6 }),
      ev("14:03:40", "inspector", "block", "Blocked for approval.", "tsk_206", { kind: "approval", for: "tvi" }),
      ev("14:09:15", "tvi", "approve", "Approved by the teacher.", "tsk_206"),
      ev("14:09:17", "intake", "publish", "Published to the library.", "tsk_207"),
    ],
  },
  {
    id: "photo-p1f3",
    wsId: "ws-bio7-ch4",
    title: "Photograph: student at a microscope",
    kind: "photo",
    state: "described",
    board: board(3),
    versions: [],
    description:
      "A photograph of a student looking into a light microscope on a lab bench. The photo is decorative: it does not carry information needed to answer the questions. Suggested transcriber’s note: “Photo: a student uses a light microscope.”",
    events: [
      ev("14:01:12", "intake", "created", "Worksheet “Biology 7 · Chapter 4 review” received. 3 figures found.", undefined, { plan: "pln_ws7bio04" }),
      ev("14:01:24", "triage", "claim", "Claimed triage.", "tsk_301"),
      ev("14:01:52", "triage", "decision", "DESCRIBE. A photograph with no countable structure. Tactile guidelines say to describe pictures like this in words rather than emboss them.", "tsk_301", { model: "anthropic/claude-sonnet-4.5", cost_usd: 0.012 }),
      ev("14:01:53", "triage", "artifact", "Drafted a one-sentence description for the transcriber’s note.", "tsk_301"),
    ],
  },
  {
    id: "bars-p2f1",
    wsId: "ws-sci7-wk15",
    title: "Rainfall by month",
    kind: "chart",
    state: "published",
    board: { plan: "pln_ws7sci15", tasks: board(4).tasks },
    versions: [version("bars-p2f1", 1, graphEvidence("closest pair 3.6 mm (value label ↔ bar top)", "5 bars found, 5 expected · 2 textures", "bar heights within 0.4 mm", "11 of 11 labels match"), { created: at("13:41:10"), labels: [lab("rain mm", 186, 150)] })],
    events: [
      ev("13:39:02", "intake", "created", "Worksheet “Science 7 · Week 15 data practice” received. 3 figures found.", undefined, { plan: "pln_ws7sci15" }),
      ev("13:39:10", "triage", "decision", "MAKE. Bar chart with 5 bars: read the values, rebuild from data.", "tsk_401", { cost_usd: 0.01 }),
      ev("13:39:12", "tracer", "claim", "Claimed trace.", "tsk_402"),
      ev("13:40:20", "tracer", "artifact", "Wrote figure.py v1 from the 5 printed values; alternating dot / line textures (rule #2).", "tsk_402", { cost_usd: 0.036, v: 1 }),
      ev("13:41:10", "builder", "artifact", "Built v1 in Vercel Sandbox.", "tsk_404", { v: 1 }),
      ev("13:41:52", "inspector", "evidence", "PASS. 6 of 6 checks passed.", "tsk_405", { verdict: "PASS", v: 1, passed: 6, total: 6 }),
      ev("13:48:30", "tvi", "approve", "Approved by the teacher.", "tsk_406"),
      ev("13:48:33", "intake", "publish", "Published to the library.", "tsk_407"),
    ],
  },
  {
    id: "trip-p2f2",
    wsId: "ws-sci7-wk15",
    title: "A bicycle trip (distance–time)",
    kind: "graph",
    state: "inspecting",
    board: { plan: "pln_ws7sci15", tasks: board(5).tasks },
    versions: [version("trip-p2f2", 1, null, { created: at("14:10:44"), labels: [lab("time", 150, 22), lab("km", 12, 166)] })],
    events: [
      ev("14:08:30", "triage", "decision", "MAKE. Line graph with 5 data points.", "tsk_501", { cost_usd: 0.01 }),
      ev("14:08:33", "tracer", "claim", "Claimed trace.", "tsk_502"),
      ev("14:09:58", "tracer", "artifact", "Wrote figure.py v1: 5 points, 4 segments.", "tsk_502", { cost_usd: 0.029, v: 1 }),
      ev("14:10:44", "builder", "artifact", "Built v1 in Vercel Sandbox.", "tsk_504", { v: 1 }),
      ev("14:10:46", "inspector", "claim", "Claimed inspect.", "tsk_505"),
    ],
  },
  {
    id: "sine-p2f3",
    wsId: "ws-sci7-wk15",
    title: "y = sin x",
    kind: "graph",
    state: "tracing",
    board: { plan: "pln_ws7sci15", tasks: board(6).tasks },
    versions: [],
    events: [
      ev("14:10:02", "triage", "decision", "MAKE. Function graph: rebuild from its equation.", "tsk_601", { cost_usd: 0.009 }),
      ev("14:10:05", "tracer", "claim", "Claimed trace.", "tsk_602"),
      ev("14:10:06", "transcriber", "claim", "Claimed braille.", "tsk_603"),
    ],
  },
];

export const fixtureWorksheets: Worksheet[] = [
  { id: "ws-bio7-ch4", title: "Biology 7 · Chapter 4 review", created: at("14:01:12"), figures: ["cell-p1f1", "parabola-p1f2", "photo-p1f3"], board: { plan: "pln_ws7bio04" } },
  { id: "ws-sci7-wk15", title: "Science 7 · Week 15 data practice", created: at("13:39:02"), figures: ["bars-p2f1", "trip-p2f2", "sine-p2f3"], board: { plan: "pln_ws7sci15" } },
];

export const fixtureRules: Rule[] = [
  { n: 1, text: "Put the Braille key in the top-right corner of every plate, so the student finds it in the same place each time.", plate: "bars-p2f1", plateTitle: "Rainfall by month", t: at("11:20:00"), note: "He always looks for the key top right. Keep it there.", by: "tvi" },
  { n: 2, text: "Neighbouring bars in a bar chart must use different textures (dots next to lines), never the same texture twice in a row.", plate: "bars-p2f1", plateTitle: "Rainfall by month", t: at("11:42:00"), note: "Two dotted bars side by side feel like one wide bar.", by: "tvi" },
  { n: 3, text: "Leader lines are dashed and never cross a raised outline; stop them 3 mm short of the shape they point to.", plate: "cell-p1f1", plateTitle: "Parts of an animal cell", t: at("12:15:00"), note: "The leader looked like part of the membrane.", by: "tvi" },
];
