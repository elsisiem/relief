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
    </div>
  );
}
