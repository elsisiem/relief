import { NextResponse } from "next/server";
import { put } from "@vercel/blob";
import { blobReady, enqueue, forward } from "@/lib/inbox";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const type = req.headers.get("content-type") ?? "";
    let payload: Record<string, unknown>;
    if (type.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      if (!(file instanceof File)) return NextResponse.json({ ok: false, error: "No file was attached." }, { status: 400 });
      if (file.size > 20 * 1024 * 1024) return NextResponse.json({ ok: false, error: "That file is larger than 20 MB." }, { status: 413 });
      if (!/^image\/|pdf$/.test(file.type)) return NextResponse.json({ ok: false, error: "Use a PDF or an image (PNG, JPG)." }, { status: 415 });
      if (!blobReady()) return NextResponse.json({ ok: false, error: "Storage is not connected on this deployment, so the worksheet could not be saved." }, { status: 503 });
      const safe = file.name.replace(/[^\w.\-]+/g, "_").slice(-80) || "worksheet";
      const up = await put(`relief/inbox/files/${Date.now()}-${safe}`, file, { access: "public", addRandomSuffix: true, contentType: file.type });
      payload = { file_url: up.url, filename: file.name, content_type: file.type, title: file.name.replace(/\.[^.]+$/, "") };
    } else {
      const j = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      if (!j.sample) return NextResponse.json({ ok: false, error: "Attach a worksheet or choose the sample." }, { status: 400 });
      payload = { sample: true, title: "Sample worksheet" };
    }
    const fwd = await forward("/intake", payload).catch(() => null);
    if (fwd) return NextResponse.json({ ok: true, ...fwd, message: "Received. Triage is reading the figures now; they appear on the floor below." });
    if (!blobReady()) return NextResponse.json({ ok: false, error: "The factory is not connected to this deployment yet. The plates below are samples." }, { status: 503 });
    const q = await enqueue("intake", payload);
    return NextResponse.json({ ok: true, queued: q.id, message: "Received and queued for the factory. Its figures appear on the floor below as triage picks them up." });
  } catch (e) {
    console.error("intake failed", e);
    return NextResponse.json({ ok: false, error: "The worksheet could not be handed to the factory. Nothing was changed; try again." }, { status: 500 });
  }
}
