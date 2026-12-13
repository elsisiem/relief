import { NextResponse } from "next/server";
import { strToU8, zipSync } from "fflate";
import { getSnapshot } from "@/lib/data";
import { STATE_LABEL } from "@/lib/derive";
import { packable } from "@/lib/pack";
import { MAX_PACK, plateFiles } from "@/lib/packfiles";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** One ZIP for a whole worksheet: a folder per approved plate. Unapproved plates are listed, never packed. */
export async function GET(req: Request, { params }: { params: Promise<{ wsId: string }> }) {
  const wsId = decodeURIComponent((await params).wsId);
  const snap = await getSnapshot();
  const plates = snap.plates.filter((p) => p.wsId === wsId);
  if (!plates.length) return NextResponse.json({ ok: false, error: "That worksheet was not found." }, { status: 404 });
  const ready = plates.filter(packable);
  if (!ready.length) return NextResponse.json({ ok: false, error: "No plate on this worksheet has been approved yet, so there is nothing to pack." }, { status: 409 });
  const ws = snap.worksheets.find((w) => w.id === wsId);
  const origin = new URL(req.url).origin;
  const files: Record<string, Uint8Array> = {};
  let left = MAX_PACK;
  const included: string[] = [];
  for (const p of ready) {
    const got = await plateFiles(p, origin, left);
    if (!got) continue;
    left -= got.total;
    const dir = p.id.replace(/[^\w.-]+/g, "_");
    for (const [name, data] of Object.entries(got.files)) files[`${dir}/${name}`] = data;
    included.push(`  ${dir}/  ${p.title} (v${got.v.v})`);
  }
  const described = plates.filter((p) => p.state === "described");
  const pending = plates.filter((p) => !packable(p) && p.state !== "described");
  files["README.txt"] = strToU8(
    [
      "RELIEF classroom pack for a whole worksheet",
      ws?.title ?? wsId,
      "",
      "APPROVED PLATES IN THIS PACK (one folder each; open its README.txt)",
      ...included,
      ...(described.length ? ["", "DESCRIBED IN WORDS, NOT EMBOSSED (triage's decision; use as a transcriber's note)", ...described.map((p) => `  ${p.title}: ${p.description ?? ""}`)] : []),
      ...(pending.length ? ["", "NOT IN THIS PACK (not approved by a teacher yet)", ...pending.map((p) => `  ${p.title}: ${STATE_LABEL[p.state] ?? p.state}  ${origin}/plate/${encodeURIComponent(p.id)}`)] : []),
      "",
    ].join("\n"),
  );
  const zip = zipSync(files, { level: 6 });
  const name = `relief-${wsId.replace(/[^\w.-]+/g, "_")}-classroom-pack.zip`;
  return new Response(zip.buffer as ArrayBuffer, {
    headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="${name}"`, "content-length": String(zip.byteLength), "cache-control": "no-store" },
  });
}
