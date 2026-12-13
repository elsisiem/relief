import type { Evidence, Plate, Version } from "./types";

export const packable = (p: Plate) => p.state === "approved" || p.state === "published";

/** The version the teacher approved; falls back to the newest one. */
export function approvedVersion(p: Plate): Version | undefined {
  const v = (p as unknown as { approved?: { v?: number } }).approved?.v;
  return p.versions.find((x) => x.v === v) ?? p.versions[p.versions.length - 1];
}

export interface BrailleKeyDoc {
  standard?: string;
  title?: { text?: string; unicode?: string };
  labels?: { text?: string; on_plate?: string; unicode?: string; keyed?: boolean }[];
  key?: { key?: string; text?: string; key_unicode?: string; text_unicode?: string }[];
}

export function keyText(p: Plate, v: Version, k: BrailleKeyDoc | null): string {
  const L: string[] = [`BRAILLE KEY: ${p.title} (v${v.v})`, k?.standard ? `Standard: ${k.standard}` : "", ""];
  if (k?.title?.text) L.push(`Title: ${k.title.text}`, `       ${k.title.unicode ?? ""}`, "");
  const labels = k?.labels?.length ? k.labels.map((l) => ({ text: l.text ?? "", on: l.on_plate ?? l.text ?? "", br: l.unicode ?? "" })) : (v.labels ?? []).map((l) => ({ text: l.text, on: l.onPlate ?? l.text, br: l.braille ?? "" }));
  L.push("Labels on the plate (print = Braille):");
  for (const l of labels) L.push(`  ${l.on}${l.on !== l.text ? `  (key for: ${l.text})` : ""}  =  ${l.br}`);
  if (k?.key?.length) {
    L.push("", "Key page (short key = full text):");
    for (const e of k.key) L.push(`  ${e.key} = ${e.text}`, `  ${e.key_unicode ?? ""} = ${e.text_unicode ?? ""}`);
  }
  L.push("", "The Braille lines above are Unicode Braille and can be pasted into Braille translation software.");
  return L.filter((x, i, a) => !(x === "" && a[i - 1] === "")).join("\n") + "\n";
}

export function readme(p: Plate, v: Version, files: { name: string; note?: string }[], opts: { pageUrl: string; skipped: string[] }): string {
  const ev = v.evidence;
  const printable = ev?.checks.find((c) => c.id === "printable");
  const approved = (p as unknown as { approved?: { by?: string; t?: string } }).approved;
  return [
    `RELIEF classroom pack`,
    `${p.title} (version ${v.v})`,
    `Approved by a teacher${approved?.by ? ` (${approved.by})` : ""}${approved?.t ? ` on ${approved.t.slice(0, 10)}` : ""}. Checks: ${ev ? `${ev.checks.filter((c) => c.status === "PASS").length} of ${ev.checks.length} passed (${ev.verdict})` : "see the plate page"}.`,
    `Plate page with the evidence and the Board trace: ${opts.pageUrl}`,
    "",
    "IN THIS PACK",
    ...files.map((f) => `  ${f.name}${f.note ? `  - ${f.note}` : ""}`),
    ...(opts.skipped.length ? ["", "Not included (download from the plate page):", ...opts.skipped.map((s) => `  ${s}`)] : []),
    "",
    "MAKE IT ON SWELL PAPER (most classrooms, a few minutes)",
    "  1. Print plate.pdf in black at 100% scale (turn off 'fit to page') on swell / capsule paper,",
    "     using a printer or copier your paper's maker lists as safe for it.",
    "  2. Run the sheet through the fuser (heat machine). The black areas rise.",
    "  3. Before handing it over, run a finger across one Braille label and compare it with key.txt.",
    "",
    "MAKE IT ON A 3D PRINTER",
    "  1. Open plate.stl in your slicer. Lay the plate flat, raised face up. No supports are needed.",
    "  2. 0.2 mm layers or finer; a 0.4 mm nozzle is fine. The plate is 250 x 180 mm and needs a bed of about 256 mm.",
    printable?.measured ? `  3. From the printability check (estimate): ${printable.measured}` : "  3. See checks.html for the estimated weight and print time.",
    "",
    "WHAT WAS CHECKED",
    "  checks.html is a one-page check sheet you can print and file: each check, what was measured on the final mesh,",
    "  and the rule it was held to (ADA 703.3 Braille dot geometry, 3.2 mm separation, fingertip-resolution view).",
    "  The checks were run by a separate inspector and plain code, not by the agent that drew the plate.",
    "",
    p.description ? `DESCRIPTION IN WORDS (for a transcriber's note or alt text)\n  ${p.description}\n` : "",
    "A person still decides: if the plate does not work under your student's fingers, send it back with a note on the plate page.",
    "",
  ].join("\n");
}

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function checksHtml(p: Plate, v: Version, ev: Evidence | null | undefined, pageUrl: string): string {
  const rows = (ev?.checks ?? []).map((c) => `<tr class="${esc(c.status)}"><td><b>${esc(c.status)}</b></td><td>${esc(c.name || c.id)}</td><td>${esc(c.measured ?? "")}</td><td>${esc(c.rule ?? "")}</td></tr>`).join("");
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>Check sheet: ${esc(p.title)} v${v.v}</title>
<style>body{font:14px/1.45 Georgia,serif;color:#111;max-width:7.5in;margin:.5in auto;padding:0 .25in}h1{font-size:22px;margin:0 0 4px}p{margin:4px 0}
table{border-collapse:collapse;width:100%;margin-top:14px;font:12px/1.4 Arial,sans-serif}th,td{border:1px solid #999;padding:6px 8px;text-align:left;vertical-align:top}
th{background:#eee}tr.FAIL td:first-child{color:#a3231b}tr.PASS td:first-child{color:#17613f}.sig{margin-top:28px;display:flex;gap:32px;font:12px Arial,sans-serif}.sig span{flex:1;border-top:1px solid #111;padding-top:4px}
small{color:#555;font:11px Arial,sans-serif}</style>
<h1>${esc(p.title)}</h1>
<p>Tactile plate, version ${v.v}. Verdict: <b>${esc(ev?.verdict ?? "not inspected")}</b>${ev ? ` (${ev.checks.filter((c) => c.status === "PASS").length} of ${ev.checks.length} checks passed)` : ""}.</p>
<p><small>Measured on the final mesh by a separate inspector and plain code. Full evidence, overlays and Board trace: ${esc(pageUrl)}</small></p>
<table><thead><tr><th>Result</th><th>Check</th><th>Measured</th><th>Rule it is held to</th></tr></thead><tbody>${rows}</tbody></table>
<div class="sig"><span>Checked by touch (name)</span><span>Date</span><span>Student / class</span></div>
</html>`;
}
