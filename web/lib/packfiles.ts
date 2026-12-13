import "server-only";
import { strToU8 } from "fflate";
import type { Plate } from "./types";
import { approvedVersion, checksHtml, keyText, readme, type BrailleKeyDoc } from "./pack";

export const MAX_PACK = 20 * 1024 * 1024;

/** Collects one approved plate's files. `budget` is the bytes still allowed; large files that do not fit are linked instead. */
export async function plateFiles(plate: Plate, origin: string, budget: number) {
  const v = approvedVersion(plate);
  if (!v) return null;
  const pageUrl = `${origin}/plate/${encodeURIComponent(plate.id)}`;
  const grab = async (url?: string) => {
    if (!url) return null;
    try {
      const r = await fetch(new URL(url, origin), { cache: "no-store" });
      return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
    } catch {
      return null;
    }
  };
  const ext = (u?: string) => (u?.split("?")[0].match(/\.(\w+)$/)?.[1] ?? "png").toLowerCase();
  const [pdf, stl, preview, fingertip, brailleRaw, py] = await Promise.all([grab(v.pdf_url), grab(v.stl_url), grab(v.preview_url), grab(v.fingertip_url), grab(v.braille_url), grab(v.figure_py_url)]);
  let key: BrailleKeyDoc | null = null;
  try { key = brailleRaw ? (JSON.parse(new TextDecoder().decode(brailleRaw)) as BrailleKeyDoc) : null; } catch { key = null; }

  const files: Record<string, Uint8Array> = {};
  const listing: { name: string; note?: string }[] = [];
  const skipped: string[] = [];
  let total = 0;
  const add = (name: string, data: Uint8Array | null, note: string, link?: string) => {
    if (!data) { if (link) skipped.push(`${name}: ${new URL(link, origin).href}`); return; }
    if (total + data.byteLength > budget) { skipped.push(`${name} (too large for the pack): ${link ? new URL(link, origin).href : pageUrl}`); return; }
    total += data.byteLength;
    files[name] = data;
    listing.push({ name, note });
  };
  add("plate.pdf", pdf, "swell-paper page, print at 100%", v.pdf_url);
  add("plate.stl", stl, "3D-printable plate with the Braille dots in the mesh", v.stl_url);
  add("key.txt", strToU8(keyText(plate, v, key)), "Braille key: print text and Unicode Braille");
  add("checks.html", strToU8(checksHtml(plate, v, v.evidence, pageUrl)), "one-page check sheet to print and file");
  add(`preview.${ext(v.preview_url)}`, preview, "picture of the plate");
  add(`fingertip.${ext(v.fingertip_url)}`, fingertip, "the plate at fingertip resolution");
  add("figure.py", py, "the drawing program the plate was built from");
  files["README.txt"] = strToU8(readme(plate, v, [{ name: "README.txt", note: "this page: how to make and check the plate" }, ...listing], { pageUrl, skipped }));
  return { files, total, v };
}
