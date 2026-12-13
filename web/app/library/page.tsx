import type { Metadata } from "next";
import { getSnapshot } from "@/lib/data";
import { STATE_LABEL, latest, tagsOf } from "@/lib/derive";
import { LibraryGrid, type LibItem } from "@/components/LibraryGrid";
import { PlateThumb } from "@/components/PlateThumb";
import { SampleBanner } from "@/components/SampleBanner";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Library" };

export default async function Library() {
  const snap = await getSnapshot();
  const items: LibItem[] = snap.plates.map((p) => {
    const v = latest(p);
    const ev = v?.evidence;
    return {
      id: p.id, title: p.title, kind: p.kind, state: p.state, stateLabel: STATE_LABEL[p.state] ?? p.state,
      worksheet: snap.worksheets.find((w) => w.id === p.wsId)?.title,
      tags: tagsOf(p, snap.worksheets.find((w) => w.id === p.wsId)?.title),
      verdict: ev?.verdict, checks: ev ? `${ev.checks.filter((c) => c.status === "PASS").length}/${ev.checks.length} checks` : undefined,
      labels: (v?.labels ?? []).map((l) => l.text),
      thumb: <PlateThumb plate={p} />,
    };
  });
  const published = items.filter((i) => i.state === "published" || i.state === "approved").length;
  return (
    <div className="wrap">
      <header className="plate-head">
        <p className="eyebrow">Library</p>
        <h1>Plates a teacher has approved</h1>
        <p className="lede">Every plate here passed its checks and was approved by a person. Open one for the swell-paper PDF, the STL and the evidence, or take the whole classroom pack. Published plates are free to reuse (CC BY 4.0): a figure made once never has to be made by hand again.</p>
        {snap.source === "fixture" ? <div style={{ justifySelf: "start" }}><SampleBanner /></div> : null}
      </header>
      <section className="section" style={{ paddingTop: 8 }} aria-label="Plates">
        <LibraryGrid items={items} publishedCount={published} />
      </section>
    </div>
  );
}
