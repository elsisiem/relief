import { NextResponse } from "next/server";
import { getPlate } from "@/lib/data";
import { blobReady, enqueue, forward } from "@/lib/inbox";
import { demoDecide } from "@/lib/demo";
import { teacherKeyOk } from "@/lib/teacher";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const j = (await req.json().catch(() => ({}))) as { plateId?: string; v?: number; key?: string };
    if (!j.plateId) return NextResponse.json({ ok: false, error: "Which plate?" }, { status: 400 });
    const { plate } = await getPlate(j.plateId);
    if (!plate) return NextResponse.json({ ok: false, error: "That plate was not found." }, { status: 404 });
    if (plate.source === "fixture") return NextResponse.json({ ok: true, sample: true, message: "This is a sample plate, so nothing was written to the Board." });
    if (plate.demo) {
      if (plate.state !== "awaiting_approval") return NextResponse.json({ ok: false, error: "This demo plate has already been decided. Reset the demo to try again." }, { status: 409 });
      const d = await demoDecide(plate.id, "approve");
      if (!d) return NextResponse.json({ ok: false, error: "The demo plate could not be updated." }, { status: 500 });
      if (d.already) return NextResponse.json({ ok: false, error: "This demo plate has already been decided. Reset the demo to try again." }, { status: 409 });
      return NextResponse.json({ ok: true, demo: true, message: "Approved (demo copy, not published). Recorded as “tvi (visitor)”. Open the Board trace to see your decision as the last event." });
    }
    if (!teacherKeyOk(j.key)) return NextResponse.json({ ok: false, error: "Teacher actions are locked on real plates. Try the gate yourself on the demo copy at /demo." }, { status: 403 });
    if (plate.state !== "awaiting_approval") return NextResponse.json({ ok: false, error: "This plate is not waiting for approval any more. Reload to see where it is." }, { status: 409 });
    const payload = { plateId: plate.id, v: j.v ?? plate.versions.at(-1)?.v, task: plate.board?.tasks?.approve, by: "tvi" };
    const fwd = await forward("/approve", payload).catch(() => null);
    if (fwd) return NextResponse.json({ ok: true, ...fwd });
    if (!blobReady()) return NextResponse.json({ ok: false, error: "The Board is not connected to this deployment." }, { status: 503 });
    const q = await enqueue("approve", payload);
    return NextResponse.json({ ok: true, queued: q.id, message: "Your approval is on its way to the Board; the publish task unblocks next." });
  } catch (e) {
    console.error("approve failed", e);
    return NextResponse.json({ ok: false, error: "Could not reach the Board. Nothing was changed; try again." }, { status: 500 });
  }
}
