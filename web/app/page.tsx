import Link from "next/link";
import { getSnapshot } from "@/lib/data";
import { latest, stats } from "@/lib/derive";
import { FactoryFloor } from "@/components/FactoryFloor";
import { Intake } from "@/components/Intake";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Braille } from "@/components/Braille";
import { TouchHeadline } from "@/components/TouchHeadline";
import { ReliefArt } from "@/components/ReliefArt";
import { needsEmboss } from "@/components/PlateThumb";
import { SampleBanner } from "@/components/SampleBanner";
import { Qr } from "@/components/Qr";
import { headers } from "next/headers";

export const dynamic = "force-dynamic";

export default async function Home() {
  const snap = await getSnapshot();
  const hd = await headers();
  const host = hd.get("x-forwarded-host") ?? hd.get("host") ?? "relief-tawny.vercel.app";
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
  const wBlocked = waiting.filter((p) => !p.versions.some((x) => x.evidence?.verdict === "PASS")).length;
  const wPass = waiting.length - wBlocked;
  const order = (s: string) => (s === "awaiting_approval" ? 0 : ["published", "described", "approved"].includes(s) ? 2 : 1);
  const floor = snap.plates.slice(0, 24);
  const firstWs = [...snap.worksheets].sort((a, b) => +new Date(a.created) - +new Date(b.created))[0]?.id;
  const samplePlates = snap.plates.filter((p) => /worksheet-1/.test(p.wsId ?? "") || p.wsId === firstWs);
  const sampleThumbs = (samplePlates.length ? samplePlates : snap.plates).map((p) => p.original_url).filter((u): u is string => !!u).reverse();
  void order;

  return (
    <>
      <AutoRefresh every={4000} />
      <section className="wrap hero" aria-labelledby="hero-title">
        <div className="stack" style={{ ["--gap" as string]: "22px" }}>
          <TouchHeadline id="hero-title" text="By hand, one tactile graph takes a teacher about 1.5 hours." />
          <p className="lede">
            Her blind student needs it in class tomorrow, with everyone else. RELIEF redraws each figure on the worksheet as a swell-paper page and a
            3D-printable plate with Braille, then measures the finished plate. Nothing reaches the student until a teacher approves it.
          </p>
          <div className="row" style={{ ["--gap" as string]: "12px" }}>
            <a className="btn primary" href="#intake">Drop a worksheet</a>
            {feature ? <Link className="btn" href={`/plate/${encodeURIComponent(feature.id)}`}>{fv?.evidence?.verdict === "PASS" ? "Open a checked plate" : "Open the latest plate"}</Link> : null}
          </div>
          <p className="fineprint">1.5 hours is our working estimate. Made by hand, a figure takes from about 30 minutes to 3 hours.</p>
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
          <h2 id="intake-title">Hand over a worksheet</h2>
          <p className="muted" style={{ maxWidth: "46ch" }}>Each figure gets its own line of seven linked tasks. Photos that carry no structure are described in words, not embossed.</p>
        </div>
        <div className="glass pad"><Intake sampleThumbs={sampleThumbs} live={snap.source === "blob"} /></div>
      </section>

      <section className="wrap section" id="floor" aria-labelledby="floor-title" style={{ paddingTop: 0 }}>
        <div className="section-head">
          <h2 id="floor-title">{waiting.length ? `${waiting.length} figure${waiting.length > 1 ? "s" : ""} waiting for a teacher (${wPass} passed${wBlocked ? `, ${wBlocked} blocked` : ""})` : "Where every figure is right now"}</h2>
          <span className="live" aria-hidden="true">{snap.source === "blob" ? "Live from the Board" : "Sample data"} · {st.inFlight} in progress · {st.published} published · {st.described} described</span>
        </div>
        <FactoryFloor plates={floor} worksheets={snap.worksheets} />
        <p className="muted" style={{ marginTop: 14, fontSize: "0.9rem" }}>
          Triage, tracer, transcriber, builder and inspector are separate agents that claim tasks by name. The inspector never sees the tracer’s reasoning, only its files.
        </p>
      </section>

      <section className="wrap section" aria-labelledby="chal-title" style={{ paddingTop: 0 }}>
        <h2 id="chal-title" style={{ marginBottom: 14 }}>Two challenge entries</h2>
        <div className="chal-home">
          <Link className="glass pad chal-card" href="/trace/fig3-animal-cell-foesp">
            <span className="note-label">Best use of Vercel Board</span>
            <b>One Board task chain for the animal cell, from intake through claims, a FAIL and reopen, to the checked result and the teacher hold.</b>
            <span className="muted">Open the trace <span aria-hidden="true">→</span></span>
          </Link>
          <Link className="glass pad chal-card" href="/plate/fig3-animal-cell-foesp">
            <span className="note-label">Best use of Factory Primitives</span>
            <b>The tracer droid writes figure.py; a Sandbox inspector, a second droid and a teacher each check it before it ships.</b>
            <span className="muted">Open the plate <span aria-hidden="true">→</span></span>
          </Link>
        </div>
      </section>

      <section className="wrap section" aria-labelledby="gate-title" style={{ paddingTop: 0 }}>
        <div className="glass pad gate-band">
          <div className="stack" style={{ ["--gap" as string]: "10px" }}>
            <h2 id="gate-title">Approve a real plate from your phone</h2>
            <p className="muted" style={{ maxWidth: "56ch" }}>
              Open a plate that passed every check and approve it, or send it back with a note. No sign-in. The Board trace records what you did. It is a demo copy, so the real Board and the real rules stay clean.
            </p>
            <div className="row"><Link className="btn primary" href="/demo">Try the human gate</Link><Link className="btn" href="/rules">See what teachers taught it</Link></div>
          </div>
          <Link href="/demo" aria-label="Open the demo"><Qr value={`https://${host}/demo`} label="QR code for the try-it page" size={132} /></Link>
        </div>
      </section>

      <section className="wrap section" aria-labelledby="checks-title" style={{ paddingTop: 0 }}>
        <div className="section-head">
          <h2 id="checks-title">Six measurements, taken on the finished mesh</h2>
          <p className="muted" style={{ maxWidth: "46ch" }}>The droid that draws a plate never grades it. A separate inspector and plain code measure the built file; any failure reopens the task by itself.</p>
        </div>
        <ol className="checks">
          {CHECKS.map((c, i) => (
            <li key={c.t} className="glass pad">
              <span className="check-n" aria-hidden="true">{i + 1}</span>
              <h3>{c.t}</h3>
              <p className="muted">{c.d}</p>
              <p className="mono check-rule">{c.r}</p>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

const CHECKS = [
  { t: "Braille read-back", d: "The dots are found in the finished height map, grouped into cells and translated back. The text must equal the label.", r: "UEB Grade 1" },
  { t: "Dot geometry", d: "Every Braille dot is measured: base diameter, height, dot pitch and cell pitch.", r: "ADA 703.3 · base 1.5–1.6 mm · height 0.6–0.9 mm" },
  { t: "Separation", d: "Distinct raised features must sit far enough apart to feel like separate things.", r: "BANA / APH · ≥ 3.2 mm (1/8 in)" },
  { t: "Fingertip view", d: "The plate is blurred to what a fingertip can resolve. The shapes it can count must match the drawing’s own count.", r: "low-pass, 2 mm FWHM" },
  { t: "Fidelity", d: "Graphs: vertex and intercepts must land where the worksheet puts them. Diagrams: the outline is laid over the original.", r: "key points within 1 mm at plate scale" },
  { t: "Printable", d: "The mesh must be closed and fit the bed. Weight and print time are estimated.", r: "watertight · fits 256 mm bed" },
];
