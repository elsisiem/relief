import { NextResponse } from "next/server";
import { getPlate } from "@/lib/data";
import { blobReady, enqueue, forward } from "@/lib/inbox";
import { demoDecide } from "@/lib/demo";
import { teacherKeyOk } from "@/lib/teacher";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const j = (await req.json().catch(() => ({}))) as { plateId?: string; v?: number; note?: string; key?: string };
    const note = (j.note ?? "").trim().slice(0, 600);
    if (!j.plateId) return NextResponse.json({ ok: false, error: "Which plate?" }, { status: 400 });
    if (note.length < 4) return NextResponse.json({ ok: false, error: "Add a short note so the tracer knows what to change." }, { status: 400 });
    const { plate, snap } = await getPlate(j.plateId);
    if (!plate) return NextResponse.json({ ok: false, error: "That plate was not found." }, { status: 404 });
    const n = snap.rules.reduce((m, r) => Math.max(m, r.n), 0) + 1;
    if (plate.source === "fixture") return NextResponse.json({ ok: true, sample: true, rule: { n, text: note }, message: "This is a sample plate, so the rule was not saved." });
    if (plate.demo) {
      if (plate.state !== "awaiting_approval") return NextResponse.json({ ok: false, error: "This demo plate has already been decided. Reset the demo to try again." }, { status: 409 });
      const d = await demoDecide(plate.id, "sendback", note);
      if (!d) return NextResponse.json({ ok: false, error: "The demo plate could not be updated." }, { status: 500 });
      if (d.already) return NextResponse.json({ ok: false, error: "This demo plate has already been decided. Reset the demo to try again." }, { status: 409 });
      return NextResponse.json({ ok: true, demo: true, rule: d.rule ? { ...d.rule, id: `D${d.rule.n}` } : undefined, demoRule: true, message: "Saved as a demo rule only; the real tactile-rules skill is untouched." });
    }
    if (!teacherKeyOk(j.key)) return NextResponse.json({ ok: false, error: "Teacher actions are locked on real plates. Try the gate yourself on the demo copy at /demo." }, { status: 403 });
    if (plate.state !== "awaiting_approval") return NextResponse.json({ ok: false, error: "This plate is not waiting for a decision any more. Reload to see where it is." }, { status: 409 });
    const payload = { plateId: plate.id, v: j.v ?? plate.versions.at(-1)?.v, note, task: plate.board?.tasks?.approve, by: "tvi" };
    const fwd = (await forward("/sendback", payload).catch(() => null)) as { rule?: { n: number; text: string } } | null;
    if (fwd) return NextResponse.json({ ok: true, rule: fwd.rule ?? { n, text: note }, ...fwd });
    if (!blobReady()) return NextResponse.json({ ok: false, error: "The Board is not connected to this deployment." }, { status: 503 });
    const q = await enqueue("sendback", payload);
    return NextResponse.json({ ok: true, queued: q.id, rule: { n, text: note, id: `L${n}` }, message: "The trace task reopens with your note, and a droid tries to compile the note into a check for the whole library." });
  } catch (e) {
    console.error("sendback failed", e);
    return NextResponse.json({ ok: false, error: "Could not reach the Board. Nothing was changed; try again." }, { status: 500 });
  }
}
