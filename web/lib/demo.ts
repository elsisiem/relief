import "server-only";
import { list, put } from "@vercel/blob";
import { bustSnapshot, getSnapshot } from "./data";
import type { Plate, PlateEvent, Rule } from "./types";

// "You are the TVI": a visitor-editable copy of one real, checked plate. Everything lives under relief/demo/,
// which the factory worker never reads, so a visitor's decision cannot reach the real Board or the real rules.
const DEMO_PREFIX = "relief/demo/";
const DEMO_RULES = `${DEMO_PREFIX}rules.json`;
const platePath = (id: string) => `${DEMO_PREFIX}plates/${id}/plate.json`;

const putJson = (path: string, body: unknown) =>
  put(path, JSON.stringify(body, null, 2), { access: "public", addRandomSuffix: false, allowOverwrite: true, contentType: "application/json", cacheControlMaxAge: 60 });

async function readJson<T>(path: string): Promise<T | null> {
  const b = (await list({ prefix: path, limit: 1 })).blobs.find((x) => x.pathname === path);
  if (!b) return null;
  const r = await fetch(`${b.url}?v=${Date.now()}`, { cache: "no-store" });
  return r.ok ? ((await r.json()) as T) : null;
}

const DECIDED = /approv|sent_back|sendback|publish|rule_learned|unblock/i;

/** Pick a real plate whose newest version passed, preferring one with a FAIL → PASS history. */
export async function pickSource(): Promise<Plate | null> {
  const snap = await getSnapshot();
  const wanted = process.env.RELIEF_DEMO_SOURCE;
  const ok = snap.plates.filter((p) => p.versions.length && p.versions[p.versions.length - 1].evidence?.verdict === "PASS");
  return snap.plates.find((p) => p.id === wanted) ?? ok.find((p) => p.versions.length > 1) ?? ok[0] ?? null;
}

/** (Re)create the demo plate from its real source, waiting for the visitor's decision. */
export async function resetDemo(): Promise<{ id: string } | null> {
  const src = await pickSource();
  if (!src) return null;
  const raw = await readJson<Record<string, unknown>>(`relief/plates/${src.id}/plate.json`);
  if (!raw) return null;
  const events = (Array.isArray(raw.events) ? (raw.events as PlateEvent[]) : []);
  const cut = events.findIndex((e) => DECIDED.test(e.type));
  const kept = cut === -1 ? events : events.slice(0, cut);
  const id = `demo-${src.id}`;
  const board = { ...((raw.board as Record<string, unknown>) ?? {}) };
  const approveTask = (board.tasks as Record<string, string> | undefined)?.approve;
  const now = new Date().toISOString();
  const plate = {
    ...raw,
    id,
    demo: true,
    demo_source: src.id,
    state: "awaiting_approval",
    approved: undefined,
    published: undefined,
    sent_back: undefined,
    original_url: raw.original_url ?? src.original_url,
    board: { ...board, gate: { step: "approve", id: approveTask, kind: "approval" } },
    events: [
      ...kept.filter((e) => !/blocked/i.test(e.type)),
      { t: now, actor: "inspector", type: "blocked", text: "Demo copy: every check passed, so the approve task is blocked for a person. That person is you.", board_task: approveTask, data: { kind: "approval", demo: true } },
    ],
    updated: now,
  };
  await putJson(platePath(id), plate);
  await putJson(DEMO_RULES, []);
  bustSnapshot();
  return { id };
}

export async function demoDecide(id: string, kind: "approve" | "sendback", note?: string): Promise<{ rule?: { n: number; text: string }; already?: boolean } | null> {
  const plate = await readJson<Record<string, unknown>>(platePath(id));
  if (!plate || plate.demo !== true) return null;
  if (plate.state !== "awaiting_approval") return { already: true };
  const now = new Date().toISOString();
  const events = Array.isArray(plate.events) ? (plate.events as PlateEvent[]) : [];
  const task = ((plate.board as Record<string, unknown> | undefined)?.tasks as Record<string, string> | undefined)?.approve;
  const v = Array.isArray(plate.versions) ? (plate.versions as { v: number }[]).at(-1)?.v : undefined;
  let rule: { n: number; text: string } | undefined;
  if (kind === "approve") {
    events.push({ t: now, actor: "tvi (visitor)", type: "approved", text: `Approved v${v ?? ""} by a visitor acting as the teacher (demo copy).`, board_task: task, data: { v, demo: true } });
    plate.state = "approved";
    plate.approved = { by: "tvi (visitor)", t: now, v };
  } else {
    const rules = ((await readJson<unknown[]>(DEMO_RULES)) ?? []) as Record<string, unknown>[];
    const n = rules.length + 1;
    const text = (note ?? "").trim();
    rules.push({ id: `D${n}`, text, note: text, plates: [id], by: "tvi (visitor)", learned: now, demo: true });
    await putJson(DEMO_RULES, rules);
    rule = { n, text };
    events.push({ t: now, actor: "tvi (visitor)", type: "sent_back", text: `Sent back v${v ?? ""} with a note: “${text}”`, board_task: task, data: { v, note: text, demo: true } });
    events.push({ t: now, actor: "factory", type: "rule_learned", text: `Demo rule D${n} learned from the note. On a real plate this is appended to the tactile-rules skill and the trace task reopens; on this demo copy the factory stops here.`, data: { rule: `D${n}`, demo: true } });
    plate.state = "sent_back";
    plate.sent_back = [...((plate.sent_back as unknown[]) ?? []), { by: "tvi (visitor)", note: text, v, t: now, rule: `D${n}` }];
  }
  plate.events = events;
  plate.board = { ...((plate.board as Record<string, unknown>) ?? {}), gate: undefined };
  plate.updated = now;
  await putJson(platePath(id), plate);
  bustSnapshot();
  return { rule };
}

export type { Rule };
