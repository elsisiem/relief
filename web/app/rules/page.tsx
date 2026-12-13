import Link from "next/link";
import type { Metadata } from "next";
import { getSnapshot } from "@/lib/data";
import { RoleChip } from "@/components/Chips";
import { SampleBanner } from "@/components/SampleBanner";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Learned rules" };

export default async function Rules() {
  const snap = await getSnapshot();
  const rules = [...snap.rules].sort((a, b) => b.n - a.n);
  return (
    <div className="wrap">
      <header className="plate-head">
        <p className="eyebrow">Learned rules</p>
        <h1>What the teacher taught the factory</h1>
        <p className="lede">
          Every time a teacher sends a plate back, the note becomes a rule. Rules are appended to the <span className="mono">tactile-rules</span> skill
          that the tracer reads before it draws, so the same mistake is not made on the next worksheet.
        </p>
        {snap.source === "fixture" ? <div style={{ justifySelf: "start" }}><SampleBanner /></div> : null}
      </header>
      <section className="section" style={{ paddingTop: 8 }} aria-label="Rules">
        {rules.length ? (
          <ol className="rules" reversed>
            {rules.map((r) => (
              <li key={r.n} className="glass pad rule-card" id={`rule-${r.n}`}>
                <div className="rule-n" aria-label={`Rule ${r.n}`}>#{r.n}</div>
                <div className="stack" style={{ ["--gap" as string]: "10px" }}>
                  <p style={{ fontSize: "1.12rem", lineHeight: 1.45 }}>{r.text}</p>
                  {r.note ? <blockquote>“{r.note}”</blockquote> : null}
                  <div className="row muted" style={{ fontSize: "0.86rem" }}>
                    <RoleChip role={r.by ?? "tvi"} />
                    {r.plate ? <span>sent back <Link href={`/plate/${encodeURIComponent(r.plate)}`}>{r.plateTitle ?? r.plate}</Link></span> : null}
                    {r.t ? <time dateTime={r.t}>{new Date(r.t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles" })}</time> : null}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <div className="glass empty">No rules yet. Send a plate back with a note and it will appear here as rule #1.</div>
        )}
      </section>
      <section className="section" style={{ paddingTop: 0 }} aria-labelledby="core-title">
        <div className="section-head">
          <div className="stack" style={{ ["--gap" as string]: "6px" }}>
            <p className="eyebrow">Where it starts</p>
            <h2 id="core-title">The eight core rules</h2>
          </div>
          <p className="muted" style={{ maxWidth: "48ch", fontSize: "0.9rem" }}>
            A summary of the core section of the <span className="mono">tactile-rules</span> skill, drawn from the BANA Guidelines and Standards for Tactile Graphics and ADA 703.3. Agents cite these ids (R1 to R8) in their decisions. Learned rules override them.
          </p>
        </div>
        <ol className="core-rules">
          {CORE.map(([id, title, text]) => (
            <li key={id} className="glass pad"><span className="task-id">{id}</span><div><strong>{title}</strong> <span className="muted">{text}</span></div></li>
          ))}
        </ol>
      </section>
    </div>
  );
}

const CORE: [string, string, string][] = [
  ["R1", "Purpose first.", "Draw only what the student needs to answer the question. A figure that carries no content is described in words, not embossed."],
  ["R2", "Rebuild meaning, not pixels.", "Graphs are re-plotted from their equation or data, diagrams from their parts. Key points get a raised marker."],
  ["R3", "Separation 3.2 mm.", "Distinct raised features are at least 3.2 mm (1/8 in) apart unless they are meant to touch."],
  ["R4", "Few textures, few line types.", "At most 5 clearly different area textures and 3 line weights per plate."],
  ["R5", "Braille is fixed size.", "Enlarge the drawing, never the dots. Labels are horizontal and keep 3.2 mm clear of other features."],
  ["R6", "Keys for long labels.", "A label longer than 8 cells becomes a 1 to 2 letter key; the full word goes on the key page."],
  ["R7", "Uncluttered axes.", "5 to 10 ticks per axis, only the tick values the question needs; bars are separated by at least 3.2 mm."],
  ["R8", "Title, key page and count.", "The Braille title and key go on the key page; the plate declares how many things a fingertip should find."],
];
