import type { Plate, PlateEvent, Snapshot, Status, Version } from "./types";

export const STAGES = ["triage", "trace", "braille", "build", "inspect", "approve", "publish"] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_ROLE: Record<Stage, string> = {
  triage: "triage", trace: "tracer", braille: "transcriber", build: "builder",
  inspect: "inspector", approve: "tvi", publish: "publisher",
};

export const ROLE_LABEL: Record<string, string> = {
  intake: "Intake", triage: "Triage", tracer: "Tracer", transcriber: "Transcriber",
  builder: "Builder", inspector: "Inspector", tvi: "Teacher (TVI)", publisher: "Publisher", factory: "Factory skill", system: "System",
};
const baseRole = (r: string) => `${r ?? ""}`.toLowerCase().replace(/\s*\(.*\)\s*$/, "").trim();
export const roleLabel = (r: string) => (/visitor/i.test(`${r}`) ? "Teacher (visitor)" : ROLE_LABEL[baseRole(r)] ?? (r ? r[0].toUpperCase() + r.slice(1) : "System"));
export const roleKey = (r: string) => (ROLE_LABEL[baseRole(r)] ? baseRole(r) : "system");

export const STATE_LABEL: Record<string, string> = {
  queued: "Queued", tracing: "Tracing", building: "Building", inspecting: "Inspecting",
  reopened: "Reopened", awaiting_approval: "Needs your review", approved: "Approved",
  sent_back: "Sent back", described: "Described in words", published: "Published",
};

export interface StageView {
  /** index of the active stage; STAGES.length when everything is done */
  active: number;
  done: boolean;
  note?: "reopened" | "sent_back" | "described" | "blocked";
  role: string;
}

export function stageOf(p: Plate): StageView {
  const s = p.state;
  const at = (stage: Stage, note?: StageView["note"]): StageView => ({ active: STAGES.indexOf(stage), done: false, note, role: STAGE_ROLE[stage] });
  switch (s) {
    case "queued": return at("triage");
    case "tracing": return at("trace");
    case "reopened": return at("trace", "reopened");
    case "sent_back": return at("trace", "sent_back");
    case "building": return at("build");
    case "inspecting": return at("inspect");
    case "awaiting_approval": return at("approve", latest(p)?.evidence?.verdict === "BLOCKED" ? "blocked" : undefined);
    case "approved": return at("publish");
    case "described": return { active: 0, done: true, note: "described", role: "triage" };
    case "published": return { active: STAGES.length, done: true, role: "intake" };
    default: return at("triage");
  }
}

export const latest = (p: Plate): Version | undefined => p.versions[p.versions.length - 1];
export const verdictOf = (v?: Version): Status | null => v?.evidence?.verdict ?? null;

export type Kind = "claim" | "handoff" | "reopen" | "evidence" | "fail" | "approve" | "sendback" | "block" | "publish" | "artifact" | "decision" | "created" | "rule" | "done" | "note";

export function eventKind(e: PlateEvent): Kind {
  const t = `${e.type}`.toLowerCase();
  const text = `${e.text}`.toLowerCase();
  if (t.includes("reopen")) return "reopen";
  if (t.includes("claim")) return "claim";
  if (t.includes("handoff") || t.includes("hand_off")) return "handoff";
  if (t.includes("unblock") || t.includes("cancel")) return "note";
  if (t.includes("send") || t.includes("sent") || t.includes("reject")) return "sendback";
  if (t.includes("approv") && !t.includes("block") && !t.includes("await") && !t.includes("request")) return "approve";
  if (t.includes("block") || t.includes("await") || t.includes("request")) return "block";
  if (t === "failed" || t === "fail") return "fail";
  if (t.includes("evidence") || t.includes("inspect") || t.includes("verdict") || t.includes("check")) return "evidence";
  if (t.includes("publish")) return "publish";
  if (t.includes("rule") || t.includes("learn")) return "rule";
  if (t.includes("decision") || t === "triage") return "decision";
  if (t.includes("complete") || t === "done") {
    if (roleKey(e.actor) === "triage" || /^(make|describe|ask)\b/.test(text)) return "decision";
    if (/hand(ing|ed)?[ -]?off/.test(text)) return "handoff";
    return "done";
  }
  if (t.includes("creat") || t.includes("intake") || t.includes("plan")) return "created";
  if (t.includes("artifact") || t.includes("build") || t.includes("trace") || t.includes("braille")) return "artifact";
  return "note";
}

type Droid = { model?: string; ms?: number; usage?: { factory_credits?: number } };
function droids(p: Plate): Droid[] {
  const out: Droid[] = [];
  const take = (d: unknown) => { if (d && typeof d === "object") out.push(d as Droid); };
  take((p as unknown as { triage?: { droid?: Droid } }).triage?.droid);
  for (const v of p.versions) {
    take((v as unknown as { trace?: { droid?: Droid } }).trace?.droid);
    take((v.evidence as unknown as { review?: { droid?: Droid } } | null)?.review?.droid);
  }
  return out;
}

export function traceSummary(p: Plate) {
  const ev = p.events;
  const first = ev[0]?.t;
  const approved = ev.find((e) => eventKind(e) === "approve")?.t;
  const last = ev[ev.length - 1]?.t;
  const end = approved ?? last;
  const reopens = ev.filter((e) => eventKind(e) === "reopen").length;
  const loops = Math.max(Number((p as unknown as { loops?: number }).loops) || 0, reopens);
  let cost = 0;
  let hasCost = false;
  const models = new Set<string>();
  for (const e of ev) {
    const d = e.data ?? {};
    const c = Number(d.cost_usd ?? d.cost ?? d.gateway_cost_usd);
    if (Number.isFinite(c) && c > 0) { cost += c; hasCost = true; }
    if (typeof d.model === "string") models.add(d.model);
  }
  let credits = 0, droidMs = 0;
  const ds = droids(p);
  for (const d of ds) {
    if (d.model) models.add(d.model);
    credits += Number(d.usage?.factory_credits) || 0;
    droidMs += Number(d.ms) || 0;
  }
  const roles = [...new Set(ev.map((e) => roleKey(e.actor)))];
  return {
    first, end, approved: Boolean(approved),
    ms: first && end ? +new Date(end) - +new Date(first) : null,
    loops, cost: hasCost ? cost : null, credits: credits || null, droidRuns: ds.length, droidMs,
    models: [...models], roles, events: ev.length,
  };
}

/** Hand-making one tactile graphic takes a transcriber 30 min – 3 h; we count 1.5 h (estimate). */
export const HOURS_BY_HAND = 1.5;

export function stats(s: Snapshot) {
  const made = s.plates.filter((p) => p.versions.some((v) => v.evidence?.verdict === "PASS") || ["approved", "published"].includes(p.state)).length;
  let checks = 0, failed = 0;
  for (const p of s.plates) for (const v of p.versions) for (const c of v.evidence?.checks ?? []) { checks++; if (c.status !== "PASS") failed++; }
  const waiting = s.plates.filter((p) => p.state === "awaiting_approval").length;
  const described = s.plates.filter((p) => p.state === "described").length;
  const published = s.plates.filter((p) => p.state === "published" || p.state === "approved").length;
  const inFlight = s.plates.filter((p) => !["published", "described", "approved", "awaiting_approval"].includes(p.state)).length;
  return { made, checks, failed, hours: made * HOURS_BY_HAND, waiting, described, published, inFlight, total: s.plates.length };
}

export function fmtDuration(ms: number | null): string {
  if (ms == null || !Number.isFinite(ms)) return "–";
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ${String(s % 60).padStart(2, "0")} s`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min`;
}

export function fmtTime(t?: string): string {
  if (!t) return "";
  const d = new Date(t);
  if (Number.isNaN(+d)) return "";
  return `${d.toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit", timeZone: "America/Los_Angeles" })} PT`;
}

/** Credits as 2.1M / 845.2k / 312. */
export const fmtCredits = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(n >= 100000 ? 0 : 1)}k` : String(n));

/** True counts from the plates the factory has actually run (nothing estimated). */
export function runStats(s: Snapshot) {
  const ps = s.plates;
  const passed = ps.filter((p) => latest(p)?.evidence?.verdict === "PASS").length;
  const approved = ps.filter((p) => p.state === "approved" || p.state === "published").length;
  const described = ps.filter((p) => p.state === "described").length;
  const waiting = ps.filter((p) => p.state === "awaiting_approval").length;
  const needsHuman = ps.filter((p) => (p.board as { gate?: { step?: string } } | undefined)?.gate?.step === "inspect").length;
  let credits = 0, droidMs = 0, droidRuns = 0, reopens = 0, checks = 0, caught = 0;
  const durations: number[] = [];
  for (const p of ps) {
    const t = traceSummary(p);
    credits += t.credits ?? 0; droidMs += t.droidMs; droidRuns += t.droidRuns; reopens += t.loops;
    for (const v of p.versions) for (const c of v.evidence?.checks ?? []) { checks++; if (c.status !== "PASS") caught++; }
    const firstClaim = p.events.find((e) => eventKind(e) === "claim")?.t ?? p.events[0]?.t;
    const pass = [...p.events].reverse().find((e) => eventKind(e) === "evidence" && /PASS/.test(`${e.data?.verdict ?? e.text}`))?.t;
    if (firstClaim && pass) durations.push(+new Date(pass) - +new Date(firstClaim));
  }
  durations.sort((a, b) => a - b);
  const median = durations.length ? durations[Math.floor(durations.length / 2)] : null;
  return { figures: ps.length, passed, approved, described, waiting, needsHuman, credits, droidMs, droidRuns, reopens, checks, caught, medianMs: median, timed: durations.length };
}

export function tagsOf(p: Plate, worksheetTitle?: string): string[] {
  const out: string[] = [];
  if (p.kind) out.push(p.kind.replace(/_/g, " "));
  const own = `${p.kind ?? ""} ${p.title}`.toLowerCase();
  const w = `${worksheetTitle ?? ""} ${p.title}`.toLowerCase();
  const subject = /cell|organ|plant|anatom|bio/.test(own) ? "biology" : /graph|parabola|function|sin |x²|x\^2|equation|algebra|geometr/.test(own) ? "math" : /chart|data|survey/.test(own) ? "data" : /map|geo/.test(own) ? "geography" : null;
  const grade = /\b(?:grade|gr\.?)\s*(\d{1,2})\b|\b(\d{1,2})(?:th|rd|nd|st)[- ]grade\b/.exec(w);
  if (grade) out.push(`grade ${grade[1] ?? grade[2]}`);
  return [...new Set(out)];
}
