import Link from "next/link";
import { getSnapshot } from "@/lib/data";
import { latest, stats } from "@/lib/derive";
import { FactoryFloor } from "@/components/FactoryFloor";
import { Intake } from "@/components/Intake";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Braille } from "@/components/Braille";
import { ReliefArt } from "@/components/ReliefArt";
import { needsEmboss } from "@/components/PlateThumb";
import { SampleBanner } from "@/components/SampleBanner";

export const dynamic = "force-dynamic";

export default async function Home() {
  const snap = await getSnapshot();
  const st = stats(snap);
  const feature =
    snap.plates.find((p) => p.state === "awaiting_approval" && latest(p)?.evidence?.verdict === "PASS") ??
    snap.plates.find((p) => latest(p)?.evidence?.verdict === "PASS") ??
    snap.plates.find((p) => latest(p)?.preview_url);
  // show the newest version that passed; otherwise the newest one that has been built
  const fv = feature ? [...feature.versions].reverse().find((x) => x.evidence?.verdict === "PASS" && x.preview_url) ?? [...feature.versions].reverse().find((x) => x.preview_url) : undefined;
  const proven = (fv?.labels ?? []).filter((l) => l.match === true || (l.match == null && l.readback != null && l.readback === (l.onPlate ?? l.text)));
  const label = proven.find((l) => l.text.length >= 3 && l.text.length <= 10) ?? proven[0];
  const waiting = snap.plates.filter((p) => p.state === "awaiting_approval");
  const order = (s: string) => (s === "awaiting_approval" ? 0 : ["published", "described", "approved"].includes(s) ? 2 : 1);
  const floor = [...snap.plates].sort((a, b) => order(a.state) - order(b.state)).slice(0, 14);

  return (
    <>
      <AutoRefresh every={4000} />
      <section className="wrap hero" aria-labelledby="hero-title">
        <div className="stack" style={{ ["--gap" as string]: "22px" }}>
          <p className="eyebrow">Tactile graphics factory for blind students</p>
          <h1 id="hero-title">
            Tomorrow’s worksheet, ready to <em>touch</em> tonight.
          </h1>
          <p className="lede">
            Drop a worksheet. Agents redraw every figure as a swell-paper page and a 3D-printable plate with Braille. Independent checks read the
            Braille back off the mesh and test each plate at fingertip resolution. You approve it, or send it back with a note.
          </p>
          <div className="row" style={{ ["--gap" as string]: "12px" }}>
            <a className="btn primary" href="#intake">Drop a worksheet</a>
            {feature ? <Link className="btn" href={`/plate/${encodeURIComponent(feature.id)}`}>{fv?.evidence?.verdict === "PASS" ? "Open a checked plate" : "Open the latest plate"}</Link> : null}
          </div>
        </div>
        {feature && fv?.preview_url ? (
          <div className="hero-art">
            <Link href={`/plate/${encodeURIComponent(feature.id)}`} className="hero-plate" style={{ display: "block" }} aria-label={`Open the plate: ${feature.title}`}>
              {needsEmboss(fv.preview_url) ? (
                <ReliefArt src={fv.preview_url} alt={`Tactile plate, lit from the side: ${feature.title}`} mm={feature.plate_mm} />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={fv.preview_url} alt={`Tactile plate, lit from the side: ${feature.title}`} style={{ width: "100%" }} />
              )}
            </Link>
            {label ? (
              <div className="hero-tag glass">
                <Braille text={label.onPlate ?? label.text} braille={label.braille} size={5} />
                <span>
                  read back from the mesh: <strong>{label.readback ?? label.text}</strong> <span aria-hidden="true">✓</span>
                </span>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="wrap" aria-label="Factory totals">
        <div className="glass counters">
          <div className="counter"><b className="num">{st.made}</b><span>plates made and checked</span></div>
          <div className="counter"><b className="num">{st.checks}</b><span>independent checks run{st.failed ? `, ${st.failed} caught a problem` : ""}</span></div>
          <div className="counter"><b className="num">{st.hours.toLocaleString("en-US", { maximumFractionDigits: 1 })} h</b><span>of hand work saved, at an estimated 1.5 h per figure</span></div>
        </div>
        {snap.source === "fixture" ? <SampleBanner /> : null}
      </section>

      <section className="wrap section" id="intake" aria-labelledby="intake-title">
        <div className="section-head">
          <div className="stack" style={{ ["--gap" as string]: "6px" }}>
            <p className="eyebrow">Step 1</p>
            <h2 id="intake-title">Hand over a worksheet</h2>
          </div>
          <p className="muted" style={{ maxWidth: "46ch" }}>Each figure gets its own line of seven linked tasks. Photos that carry no structure are described in words, not embossed.</p>
        </div>
        <div className="glass pad"><Intake sampleThumbs={snap.plates.map((p) => p.original_url).filter((u): u is string => !!u)} live={snap.source === "blob"} /></div>
      </section>

      <section className="wrap section" id="floor" aria-labelledby="floor-title" style={{ paddingTop: 0 }}>
        <div className="section-head">
          <div className="stack" style={{ ["--gap" as string]: "6px" }}>
            <p className="eyebrow">Factory floor</p>
            <h2 id="floor-title">{waiting.length ? `${waiting.length} plate${waiting.length > 1 ? "s" : ""} waiting for you` : "Every figure, where it is right now"}</h2>
          </div>
          <span className="live" aria-hidden="true">{snap.source === "blob" ? "Live from the Board" : "Sample data"} · {st.inFlight} in progress · {st.published} published · {st.described} described</span>
        </div>
        <FactoryFloor plates={floor} />
        <p className="muted" style={{ marginTop: 14, fontSize: "0.9rem" }}>
          Triage, tracer, transcriber, builder and inspector are separate agents that claim tasks by name. The inspector never sees the tracer’s reasoning, only its files.
        </p>
      </section>
    </>
  );
}
