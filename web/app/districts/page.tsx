import Link from "next/link";
import type { Metadata } from "next";
import { getSnapshot } from "@/lib/data";
import { HOURS_BY_HAND, fmtDuration, runStats } from "@/lib/derive";
import { SampleBanner } from "@/components/SampleBanner";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "For districts" };

const Est = () => <span className="est">estimate</span>;

export default async function Districts() {
  const snap = await getSnapshot();
  const r = runStats(snap);
  const kfmt = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 100000 ? 0 : 1)}k` : String(n));
  return (
    <div className="wrap">
      <header className="plate-head">
        <p className="eyebrow">For districts and vision programs</p>
        <h1>The figure arrives with the worksheet, not next week.</h1>
        <p className="lede">
          A blind student’s graphics are made by hand today: collage, swell paper, an embosser. Each figure takes a transcriber 30 minutes to 3 hours <Est />, so
          figures arrive days late or are marked “omitted”. RELIEF makes the plate in minutes, proves it with measurements, and leaves the decision with the teacher.
        </p>
      </header>

      <section aria-labelledby="run-title" className="section" style={{ paddingTop: 8 }}>
        <div className="section-head">
          <div className="stack" style={{ ["--gap" as string]: "6px" }}>
            <p className="eyebrow">Measured, not estimated</p>
            <h2 id="run-title">What the factory has actually run</h2>
          </div>
          <p className="muted" style={{ maxWidth: "44ch", fontSize: "0.9rem" }}>Counted live from the plates on the <Link href="/">factory floor</Link>. Every number links back to a plate and its Board trace.</p>
        </div>
        <div className="glass summary">
          <div><b className="num">{r.figures}</b><span>figures taken in</span></div>
          <div><b className="num">{r.passed}</b><span>plates that passed every check</span></div>
          <div><b className="num">{r.described}</b><span>described in words instead (triage’s call)</span></div>
          <div><b className="num">{r.waiting}</b><span>waiting for a person right now</span></div>
          <div><b className="num">{r.approved}</b><span>approved by a person and published</span></div>
          <div><b className="num">{r.caught}</b><span>failed checks caught before a student touched anything ({r.checks} checks run, {r.reopens} automatic redraws)</span></div>
          {r.medianMs != null ? <div><b className="num">{fmtDuration(r.medianMs)}</b><span>median time from first claim to a passing inspection ({r.timed} plates)</span></div> : null}
          {r.credits ? <div><b className="num">{kfmt(r.credits)}</b><span>Factory credits used across {r.droidRuns} droid runs</span></div> : null}
        </div>
        {snap.source === "fixture" ? <SampleBanner /> : null}
      </section>

      <section aria-labelledby="price-title" className="section" style={{ paddingTop: 0 }}>
        <div className="section-head">
          <div className="stack" style={{ ["--gap" as string]: "6px" }}>
            <p className="eyebrow">Proposed pricing <Est /></p>
            <h2 id="price-title">Free for a teacher. A plan for a district.</h2>
          </div>
          <p className="muted" style={{ maxWidth: "44ch", fontSize: "0.9rem" }}>These prices are a proposal, not an offer you can buy today. They are here so the arithmetic can be checked.</p>
        </div>
        <div className="price">
          <div className="glass pad">
            <h3>Individual teacher</h3>
            <p><b className="big">$0</b></p>
            <ul className="ticks">
              <li>The open library: every published plate, with its evidence, free to reuse (CC BY 4.0)</li>
              <li>Classroom packs: swell-paper PDF, STL, Braille key, check sheet</li>
              <li>Drop in a worksheet and review the plates yourself</li>
            </ul>
            <Link className="btn" href="/library" style={{ justifySelf: "start" }}>Browse the library</Link>
          </div>
          <div className="glass pad">
            <h3>District plan</h3>
            <p><b className="big">$600</b> <span className="muted">per blind student, per year</span> <Est /></p>
            <ul className="ticks">
              <li>A private queue: every worksheet for every class the student sits in</li>
              <li>The district’s own learned rules, taught by its teachers’ send-backs</li>
              <li>A check sheet per plate to file with the student’s records</li>
              <li>A full trace of who made, measured and approved each plate</li>
            </ul>
            <Link className="btn primary" href="/#intake" style={{ justifySelf: "start" }}>Request a figure</Link>
          </div>
          <div className="glass pad">
            <h3>The arithmetic</h3>
            <ul className="ticks">
              <li>20 to 60 figures a week per student <Est /></li>
              <li>{HOURS_BY_HAND} hours by hand per figure, the midpoint of 30 minutes to 3 hours <Est /></li>
              <li>At 20 figures a week that is about {20 * HOURS_BY_HAND} hours of transcriber time, every week, per student <Est /></li>
              <li>Each plate published to the open library costs the next teacher nothing</li>
            </ul>
            <p className="muted" style={{ fontSize: "0.9rem" }}>
              IDEA requires that students who are blind receive accessible instructional materials in a timely manner (34 CFR §300.172). A figure that arrives a
              week late is a compliance gap, not a nice-to-have.
            </p>
          </div>
        </div>
      </section>

      <section className="section" style={{ paddingTop: 0 }} aria-labelledby="not-title">
        <div className="glass pad stack">
          <h2 id="not-title" style={{ fontSize: "1.4rem" }}>What RELIEF does not claim</h2>
          <ul className="ticks">
            <li>No plate is handed to a student without a teacher’s approval. Unapproved plates cannot be downloaded as a pack.</li>
            <li>Photographs and decorative pictures are described in words, not embossed. Refusing to make a useless plate is part of the job.</li>
            <li>The checks measure geometry: Braille dots, spacing, what a fingertip can resolve. Whether the plate teaches the idea is the teacher’s call.</li>
            <li>There is no print-ordering service. You print on your own swell paper or 3D printer.</li>
          </ul>
        </div>
      </section>
    </div>
  );
}
