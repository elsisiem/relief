import Link from "next/link";
import type { Metadata } from "next";
import { getSnapshot, getText } from "@/lib/data";
import { RoleChip, StatusChip } from "@/components/Chips";
import { SampleBanner } from "@/components/SampleBanner";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Learned rules" };

export default async function Rules() {
  const snap = await getSnapshot();
  const rules = [...snap.rules].sort((a, b) => b.n - a.n);
  const code = Object.fromEntries(await Promise.all(rules.filter((r) => r.code_url).slice(0, 8).map(async (r) => [r.n, await getText(r.code_url)] as const)));
  const titleOf = (id: string) => snap.plates.find((p) => p.id === id)?.title ?? id;
  return (
    <div className="wrap">
      <header className="plate-head">
        <p className="eyebrow">Learned rules</p>
        <h1>What the teacher taught the factory</h1>
        <p className="lede">
          Every time a teacher sends a plate back, the note becomes a rule. It is appended to the <span className="mono">tactile-rules</span> skill
          that the tracer reads before it draws. Where the note can be measured, a droid also compiles it into a check, proves the check on the plate that was sent back, and runs it over the whole library.
        </p>
        {snap.source === "fixture" ? <div style={{ justifySelf: "start" }}><SampleBanner /></div> : null}
      </header>
      <section className="section" style={{ paddingTop: 8 }} aria-label="Rules">
        {rules.length ? (
          <ol className="rules" reversed>
            {rules.map((r) => (
              <li key={r.n} className="glass pad rule-card" id={`rule-${r.n}`}>
                <div className="rule-n" aria-label={`Rule ${r.id ?? r.n}`}>{r.id ?? `#${r.n}`}</div>
                <div className="stack" style={{ ["--gap" as string]: "10px" }}>
                  <p style={{ fontSize: "1.12rem", lineHeight: 1.45 }}>{r.text}</p>
                  {r.note ? <blockquote>“{r.note}”</blockquote> : null}
                  {r.status || r.sweep || r.code_url ? (
                    <div className="well pad stack rule-test" style={{ ["--gap" as string]: "10px" }}>
                      <div className="row">
                        <span className="eyebrow">Regression test</span>
                        {r.status === "compiled" && r.validated ? <StatusChip status="PASS">Compiled into a check</StatusChip>
                          : r.status === "not_checkable" || r.checkable === false ? <span className="chip">Not checkable by machine · prose only</span>
                          : r.status ? <StatusChip status="BLOCKED">Prose only · the check could not be proven</StatusChip> : null}
                        {r.code_url && r.validated ? <a className="task-id" href={r.code_url} target="_blank" rel="noreferrer">{r.id ?? `L${r.n}`}.py</a> : null}
                        {r.compiler?.credits ? <span className="muted" style={{ fontSize: "0.8rem" }}>{Math.round(r.compiler.credits / 1000)}k Factory credits to compile</span> : null}
                      </div>
                      {r.status === "not_checkable" || r.checkable === false ? <p className="muted" style={{ fontSize: "0.9rem" }}>This note cannot be measured by a machine, so it stays a written rule for the tracer. {r.reason}</p> : null}
                      {r.status && r.status !== "compiled" && r.status !== "not_checkable" && r.checkable !== false ? <p className="muted" style={{ fontSize: "0.9rem" }}>The compiled check did not reproduce the teacher’s verdict, so it is not used. {r.reason}</p> : null}
                      {r.validation?.sent_back ? (
                        <p style={{ fontSize: "0.9rem" }}><StatusChip status={r.validation.sent_back.status === "FAIL" ? "FAIL" : "BLOCKED"}>{r.validation.sent_back.status}</StatusChip> on the plate the teacher sent back: <span className="mono">{r.validation.sent_back.measured}</span></p>
                      ) : null}
                      {r.validation?.corrected ? (
                        <p style={{ fontSize: "0.9rem" }}><StatusChip status={r.validation.corrected.status === "PASS" ? "PASS" : "FAIL"}>{r.validation.corrected.status}</StatusChip> on the corrected plate: <span className="mono">{r.validation.corrected.measured}</span></p>
                      ) : null}
                      {r.sweep ? (
                        r.sweep.pending ? <p className="muted" style={{ fontSize: "0.9rem" }}>Sweeping the library with this check now…</p> : (
                          <div className="stack" style={{ ["--gap" as string]: "6px", fontSize: "0.9rem" }}>
                            <p>
                              <strong>Re-checked {r.sweep.checked ?? 0} library plate{r.sweep.checked === 1 ? "" : "s"}:</strong> {r.sweep.passed ?? 0} pass{r.sweep.not_applicable ? ` (${r.sweep.not_applicable} where the rule does not apply)` : ""}, {r.sweep.violated?.length ?? 0} violate it
                              {r.sweep.violated?.length ? (r.sweep.dry ? " (reported only)." : " and were reopened by themselves.") : "."}
                            </p>
                            {r.sweep.violated?.length ? (
                              <p className="row" style={{ ["--gap" as string]: "6px" }}>
                                <span className="muted">Board traces of the reopened plates:</span>
                                {r.sweep.violated.map((id) => <Link key={id} className="chip FAIL" href={`/trace/${encodeURIComponent(id)}`}>{titleOf(id)}</Link>)}
                              </p>
                            ) : null}
                            {(r.sweep.results ?? []).filter((x) => x.status === "FAIL").map((x) => (
                              <p key={x.plate}><StatusChip status="FAIL" /> <Link href={`/plate/${encodeURIComponent(x.plate)}`}>{titleOf(x.plate)}</Link>{x.v ? ` v${x.v}` : ""}: <span className="mono">{x.measured}</span></p>
                            ))}
                          </div>
                        )
                      ) : null}
                      {code[r.n] ? (
                        <details open={r.n === rules.find((x) => code[x.n])?.n}>
                          <summary style={{ cursor: "pointer", fontWeight: 600, fontSize: "0.9rem", minHeight: 32 }}>Read the check the droid wrote</summary>
                          <div className="diff" role="region" aria-label={`Code for rule ${r.id ?? r.n}`} tabIndex={0} style={{ marginTop: 8, maxHeight: 420, overflowY: "auto" }}>
                            {String(code[r.n]).replace(/\n$/, "").split("\n").map((line, i) => <div key={i}><span aria-hidden="true" /><span>{line || " "}</span></div>)}
                          </div>
                        </details>
                      ) : null}
                    </div>
                  ) : null}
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
