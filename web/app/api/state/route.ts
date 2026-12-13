import { NextResponse } from "next/server";
import { getSnapshot } from "@/lib/data";
import { stats } from "@/lib/derive";

export const dynamic = "force-dynamic";

export async function GET() {
  const snap = await getSnapshot();
  return NextResponse.json({ source: snap.source, fetchedAt: snap.fetchedAt, stats: stats(snap), plates: snap.plates.map((p) => ({ id: p.id, title: p.title, state: p.state, versions: p.versions.length, events: p.events.length })), rules: snap.rules.length }, { headers: { "cache-control": "no-store" } });
}
