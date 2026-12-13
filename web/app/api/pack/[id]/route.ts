import { NextResponse } from "next/server";
import { zipSync } from "fflate";
import { getPlate } from "@/lib/data";
import { packable } from "@/lib/pack";
import { MAX_PACK, plateFiles } from "@/lib/packfiles";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { plate } = await getPlate(id);
  if (!plate) return NextResponse.json({ ok: false, error: "That plate was not found." }, { status: 404 });
  if (!packable(plate)) {
    return NextResponse.json({ ok: false, error: "A classroom pack is only made for plates a teacher has approved. This one is not approved yet.", state: plate.state }, { status: 409 });
  }
  const got = await plateFiles(plate, new URL(req.url).origin, MAX_PACK);
  if (!got) return NextResponse.json({ ok: false, error: "This plate has no built version." }, { status: 409 });
  const zip = zipSync(got.files, { level: 6 });
  const name = `relief-${plate.id.replace(/[^\w.-]+/g, "_")}-v${got.v.v}-classroom-pack.zip`;
  return new Response(zip.buffer as ArrayBuffer, {
    headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="${name}"`, "content-length": String(zip.byteLength), "cache-control": "no-store" },
  });
}
