import "server-only";
import { cache } from "react";
import { list, type ListBlobResultBlob } from "@vercel/blob";
import type { BrailleLabel, Evidence, Plate, Rule, Snapshot, Version, Worksheet } from "./types";
import { fixturePlates, fixtureRules, fixtureWorksheets, FIGURE_PY } from "@/fixtures";

const PREFIX = "relief/";
const TTL_MS = 2500;

let memo: { at: number; snap: Promise<Snapshot> } | null = null;

const hasBlob = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN) && process.env.RELIEF_FIXTURES !== "1";

async function getJson<T>(url: string, stamp?: Date | string): Promise<T | null> {
  try {
    const u = stamp ? `${url}${url.includes("?") ? "&" : "?"}v=${new Date(stamp).getTime()}` : url;
    const r = await fetch(u, { cache: "no-store" });
    if (!r.ok) return null;
    return (await r.json()) as T;
  } catch {
    return null;
  }
}

/**
 * Overwritten blobs are served stale by the CDN for a minute or more, and query strings do not bust that cache.
 * Writers therefore also save immutable copies at <dir>/rev/<ms>.json; list() is always fresh, so the newest rev is the truth.
 */
export function newestRev<T extends { pathname: string }>(blobs: T[], dir: string): T | undefined {
  let best: T | undefined;
  let bestN = -1;
  const prefix = `${dir}/rev/`;
  for (const b of blobs) {
    if (!b.pathname.startsWith(prefix)) continue;
    const n = Number(b.pathname.slice(prefix.length).replace(/\.json$/, ""));
    if (Number.isFinite(n) && n > bestN) { bestN = n; best = b; }
  }
  return best;
}

const dirOf = (u?: string) => (u ? u.split("?")[0].replace(/\/[^/]*$/, "") : undefined);
const abs = (base: string | undefined, f?: string) => (!f ? undefined : /^(https?:)?\/\//.test(f) || f.startsWith("/") ? f : base ? `${base}/${f}` : f);

function normLabels(raw: unknown): BrailleLabel[] | undefined {
  const arr: unknown = Array.isArray(raw) ? raw : raw && typeof raw === "object" ? ((raw as Record<string, unknown>).labels ?? (raw as Record<string, unknown>).cells) : undefined;
  if (!Array.isArray(arr)) return undefined;
  const out: BrailleLabel[] = [];
  for (const it of arr) {
    if (!it || typeof it !== "object") continue;
    const o = it as Record<string, unknown>;
    const text = (o.text ?? o.label ?? o.print ?? o.expected) as string | undefined;
    const onp = o.on_plate ?? o.onPlate;
    if (typeof text !== "string") continue;
    const pos = (o.at ?? o.at_mm ?? o.pos ?? o.xy ?? o.origin) as unknown;
    const bbox = (o.bbox ?? o.bbox_mm) as unknown;
    let at: [number, number] | undefined;
    if (Array.isArray(pos) && pos.length >= 2) at = [Number(pos[0]), Number(pos[1])];
    let bb: [number, number, number, number] | undefined;
    if (Array.isArray(bbox) && bbox.length >= 4) {
      const [a, b, c, d] = bbox.map(Number);
      bb = [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)];
      if (!at) at = [bb[0], bb[3]];
    }
    const readback = (o.readback ?? o.read_back ?? o.read ?? o.decoded ?? o.back) as string | undefined;
    out.push({
      text,
      braille: (o.braille ?? o.unicode ?? o.ueb ?? o.cells_unicode) as string | undefined,
      at,
      bbox: bb,
      onPlate: typeof onp === "string" && onp !== text ? onp : undefined,
      readback: typeof readback === "string" ? readback : undefined,
      match: typeof o.match === "boolean" ? o.match : typeof o.ok === "boolean" ? (o.ok as boolean) : undefined,
      key: typeof o.key === "string" ? o.key : undefined,
    });
  }
  return out.length ? out : undefined;
}

function finishVersion(v: Version): Version {
  const base = v.base ?? dirOf(v.preview_url) ?? dirOf(v.stl_url) ?? dirOf(v.figure_py_url);
  const evidence = v.evidence && typeof v.evidence === "object" && Array.isArray(v.evidence.checks)
    ? { ...v.evidence, checks: v.evidence.checks.map((c) => ({ ...c, image: abs(base, (typeof c.image_url === "string" && c.image_url) || c.image) })) }
    : null;
  return { ...v, base, evidence };
}

async function loadFromBlob(): Promise<Snapshot | null> {
  const blobs: ListBlobResultBlob[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 5; i++) {
    const page = await list({ prefix: PREFIX, limit: 1000, cursor });
    blobs.push(...page.blobs);
    if (!page.hasMore || !page.cursor) break;
    cursor = page.cursor;
  }
  const by = new Map(blobs.map((b) => [b.pathname, b]));
  const plateFiles = blobs.filter((b) => /^relief\/plates\/[^/]+\/plate\.json$/.test(b.pathname));
  if (!plateFiles.length) return null;
  const demoFiles = blobs.filter((b) => /^relief\/demo\/plates\/[^/]+\/plate\.json$/.test(b.pathname));

  const loadPlates = async (files: ListBlobResultBlob[]) => (
    await Promise.all(
      files.map(async (pf0): Promise<Plate | null> => {
        const dir = pf0.pathname.replace(/\/plate\.json$/, "");
        const rev = newestRev(blobs, dir);
        const pf = rev ?? pf0;
        let p: Plate | null;
        if (rev) {
          p = (await getJson<Plate>(rev.url)) ?? (await getJson<Plate>(pf0.url));
        } else {
          // No immutable revs yet: the plain URL and its ?download=1 twin are cached separately, so read both and keep the newer.
          const [a, b] = await Promise.all([getJson<Plate>(pf0.url), getJson<Plate>(`${pf0.url}?download=1`)]);
          const age = (x: Plate | null) => (x ? `${x.updated ?? ""}|${String(x.events?.length ?? 0).padStart(6, "0")}` : "");
          p = age(b) > age(a) ? b : a ?? b;
        }
        if (!p || typeof p !== "object") return null;
        const id = p.id ?? dir.split("/").pop()!;
        const find = (rel: string) => by.get(`${dir}/${rel}`);
        const original = blobs.find((b) => b.pathname.startsWith(`${dir}/original.`));
        const versions = await Promise.all(
          (Array.isArray(p.versions) ? p.versions : []).map(async (raw, i): Promise<Version> => {
            const n = Number(raw.v ?? i + 1);
            const f = (name: string) => find(`v${n}/${name}`);
            const v: Version = {
              ...raw,
              v: n,
              figure_py_url: raw.figure_py_url ?? f("figure.py")?.url,
              pdf_url: raw.pdf_url ?? f("plate.pdf")?.url,
              stl_url: raw.stl_url ?? f("plate.stl")?.url,
              preview_url: raw.preview_url ?? f("preview.png")?.url,
              fingertip_url: raw.fingertip_url ?? f("fingertip.png")?.url,
              brf_url: raw.brf_url ?? (f("key.brf") ?? f("plate.brf") ?? f("labels.brf"))?.url,
              braille_url: raw.braille_url ?? f("braille.json")?.url,
              base: dirOf(f("preview.png")?.url ?? f("evidence.json")?.url ?? f("figure.py")?.url),
              created: raw.created ?? (f("preview.png") ?? f("figure.py"))?.uploadedAt?.toISOString?.(),
            };
            let evidence: unknown = raw.evidence;
            if (typeof evidence === "string") evidence = await getJson<Evidence>(evidence);
            if (!evidence && f("evidence.json")) evidence = await getJson<Evidence>(f("evidence.json")!.url, f("evidence.json")!.uploadedAt);
            v.evidence = (evidence as Evidence) ?? null;
            // labels come from the inspector's read-back details (no extra fetch); the plate page adds the Unicode cells
            const rb = (v.evidence?.checks ?? []).find((c) => c.id === "braille_readback") as Record<string, unknown> | undefined;
            v.labels = normLabels(raw.labels) ?? (rb ? normLabels(rb.details ?? rb.labels ?? rb.data) : undefined);
            return finishVersion(v);
          }),
        );
        return {
          ...p,
          id,
          title: p.title ?? id,
          state: p.state ?? "queued",
          versions: versions.sort((a, b) => a.v - b.v),
          events: Array.isArray(p.events) ? [...p.events].sort((a, b) => +new Date(a.t) - +new Date(b.t)) : [],
          original_url: p.original_url ?? original?.url,
          source: "blob",
          updated: pf.uploadedAt.toISOString(),
        };
      }),
    )
  ).filter((p): p is Plate => p !== null);
  const [plates, demoRaw] = await Promise.all([loadPlates(plateFiles), loadPlates(demoFiles)]);
  if (!plates.length) return null;
  const demo = demoRaw.map((p) => ({ ...p, demo: true }));

  const worksheets = (
    await Promise.all(
      blobs.filter((b) => /^relief\/worksheets\/[^/]+\.json$/.test(b.pathname)).map((b) => getJson<Worksheet>(b.url, b.uploadedAt)),
    )
  ).filter((w): w is Worksheet => !!w && typeof w === "object");

  const rb = newestRev(blobs, "relief/rules") ?? by.get("relief/rules.json");
  const rules = normRules(rb ? await getJson<unknown>(rb.url, rb.uploadedAt) : null, plates);

  const drb = newestRev(blobs, "relief/demo/rules") ?? by.get("relief/demo/rules.json");
  const demoRules = normRules(drb ? await getJson<unknown>(drb.url, drb.uploadedAt) : null, demo);

  plates.sort((a, b) => +new Date(lastT(b)) - +new Date(lastT(a)));
  return { source: "blob", plates, worksheets, rules, demo, demoRules, fetchedAt: new Date().toISOString() };
}

const lastT = (p: Plate) => p.events[p.events.length - 1]?.t ?? p.updated ?? 0;

export function normRules(raw: unknown, plates: Plate[]): Rule[] {
  const arr: unknown = Array.isArray(raw) ? raw : raw && typeof raw === "object" ? (raw as Record<string, unknown>).rules : null;
  if (!Array.isArray(arr)) return [];
  return arr
    .map((it, i): Rule | null => {
      if (typeof it === "string") return { n: i + 1, text: it };
      if (!it || typeof it !== "object") return null;
      const o = it as Record<string, unknown>;
      const text = (o.text ?? o.rule ?? o.note) as string | undefined;
      if (!text) return null;
      const plate = (o.plate ?? o.plateId ?? o.plate_id ?? o.from_plate ?? (Array.isArray(o.plates) ? o.plates[0] : undefined)) as string | undefined;
      return {
        n: Number(String(o.n ?? o.id ?? o.number ?? i + 1).replace(/\D/g, "")) || i + 1,
        text: String(text),
        plate,
        plateTitle: plates.find((p) => p.id === plate)?.title,
        t: (o.t ?? o.learned ?? o.created ?? o.at) as string | undefined,
        note: o.note && o.note !== text ? String(o.note) : undefined,
        by: (o.by ?? o.actor) as string | undefined,
        id: typeof o.id === "string" ? o.id : undefined,
        status: typeof o.status === "string" ? o.status : undefined,
        checkable: typeof o.checkable === "boolean" ? o.checkable : null,
        validated: o.validated === true,
        reason: typeof o.reason === "string" && o.reason ? o.reason : undefined,
        code_url: typeof o.code_url === "string" ? o.code_url : undefined,
        compiled_at: typeof o.compiled_at === "string" ? o.compiled_at : undefined,
        compiler: o.compiler && typeof o.compiler === "object" ? (o.compiler as Rule["compiler"]) : undefined,
        validation: o.validation && typeof o.validation === "object" ? (o.validation as Rule["validation"]) : null,
        sweep: o.sweep && typeof o.sweep === "object" ? (o.sweep as Rule["sweep"]) : null,
      };
    })
    .filter((r): r is Rule => r !== null);
}

function fixtureSnapshot(): Snapshot {
  return {
    source: "fixture",
    plates: fixturePlates.map((p) => ({
      ...p,
      source: "fixture" as const,
      original_url: `/fixtures/plates/${p.id}/original.svg`,
      versions: p.versions.map(finishVersion),
    })),
    worksheets: fixtureWorksheets,
    rules: fixtureRules,
    demo: [],
    demoRules: [],
    fetchedAt: new Date().toISOString(),
  };
}

async function load(): Promise<Snapshot> {
  if (hasBlob()) {
    try {
      const snap = await loadFromBlob();
      if (snap) return snap;
    } catch (e) {
      console.error("blob load failed, using sample data", e);
    }
  }
  return fixtureSnapshot();
}

/** Real plates from Blob when any exist; otherwise the bundled sample plates. */
export const bustSnapshot = () => { memo = null; };

export const getSnapshot = cache(async (): Promise<Snapshot> => {
  const now = Date.now();
  if (!memo || now - memo.at > TTL_MS) memo = { at: now, snap: load() };
  return memo.snap;
});

export async function getPlate(id: string): Promise<{ plate: Plate | null; snap: Snapshot }> {
  const snap = await getSnapshot();
  const want = decodeURIComponent(id);
  return { plate: snap.plates.find((p) => p.id === want) ?? snap.demo.find((p) => p.id === want) ?? null, snap };
}

/** Adds the Unicode Braille cells (and positions, before inspection) from the engine's braille.json. */
export async function withBraille(v: Version): Promise<BrailleLabel[]> {
  const have = v.labels ?? [];
  if (!v.braille_url || v.braille_url.startsWith("/")) return have;
  const fromEngine = normLabels(await getJson<unknown>(v.braille_url)) ?? [];
  if (!have.length) return fromEngine;
  return have.map((l) => {
    const m = fromEngine.find((e) => e.text === l.text) ?? fromEngine.find((e) => (e.onPlate ?? e.text) === (l.onPlate ?? l.text));
    return m ? { ...l, braille: l.braille ?? m.braille, bbox: l.bbox ?? m.bbox, at: l.at ?? m.at } : l;
  });
}

export async function getText(url?: string): Promise<string | null> {
  if (!url) return null;
  if (FIGURE_PY[url]) return FIGURE_PY[url];
  if (url.startsWith("/")) return null;
  try {
    const r = await fetch(url, { cache: "no-store" });
    return r.ok ? await r.text() : null;
  } catch {
    return null;
  }
}
