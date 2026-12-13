import { NextResponse } from "next/server";
import { resetDemo } from "@/lib/demo";
import { blobReady } from "@/lib/inbox";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!blobReady()) return NextResponse.json({ ok: false, error: "Storage is not connected on this deployment." }, { status: 503 });
  try {
    const r = await resetDemo();
    if (!r) return NextResponse.json({ ok: false, error: "No checked plate is available to copy yet. Try again when one has passed inspection." }, { status: 409 });
    if ((req.headers.get("accept") ?? "").includes("text/html")) return NextResponse.redirect(new URL(`/plate/${encodeURIComponent(r.id)}`, req.url), 303);
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    console.error("demo reset failed", e);
    return NextResponse.json({ ok: false, error: "The demo could not be reset. Try again." }, { status: 500 });
  }
}
