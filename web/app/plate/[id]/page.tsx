import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getPlate, getText, withBraille } from "@/lib/data";
import { STATE_LABEL, eventKind, fmtTime } from "@/lib/derive";
import { diffLines } from "@/lib/diff";
import { AutoRefresh } from "@/components/AutoRefresh";
import { RoleChip, StateChip, StatusChip } from "@/components/Chips";
import { PlateViewer } from "@/components/PlateViewer";
import { needsEmboss } from "@/components/PlateThumb";
import { EvidenceTable } from "@/components/EvidenceTable";
import { Decision } from "@/components/Decision";
import { teacherKeyOk } from "@/lib/teacher";
import { SampleBanner } from "@/components/SampleBanner";
import { packable } from "@/lib/pack";
import { ResetDemo } from "@/components/ResetDemo";
import { FactoryChallenge } from "@/components/Challenges";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string; view?: string; key?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { plate } = await getPlate((await params).id);
  return { title: plate ? plate.title : "Plate not found" };
}

export default async function PlatePage({ params, searchParams }: Props) {
  const { id } = await params;
  const { v: vq, view, key } = await searchParams;
  const { plate, snap } = await getPlate(id);
  if (!plate) notFound();
  const ws = snap.worksheets.find((w) => w.id === plate.wsId);
  const versions = plate.versions;
  const cur = versions.find((x) => String(x.v) === vq) ?? versions[versions.length - 1];
  const isLatest = cur && cur.v === versions[versions.length - 1]?.v;
  const prev = cur ? versions.filter((x) => x.v < cur.v).pop() : undefined;
  const [curPy, prevPy, labels] = await Promise.all([getText(cur?.figure_py_url), getText(prev?.figure_py_url), cur ? withBraille(cur) : Promise.resolve([])]);
  const triage = (plate as unknown as { triage?: { decision?: string; reason?: string } }).triage;
  const diff = curPy != null ? (prevPy != null ? diffLines(prevPy, curPy) : curPy.replace(/\n$/, "").split("\n").map((text) => ({ op: " " as const, text }))) : null;
  const changed = diff && prevPy != null ? { add: diff.filter((d) => d.op === "+").length, del: diff.filter((d) => d.op === "-").length } : null;
  const ev = cur?.evidence ?? null;
  const passed = ev ? ev.checks.filter((c) => c.status === "PASS").length : 0;
  const reopen = [...plate.events].reverse().find((e) => eventKind(e) === "fail") ?? [...plate.events].reverse().find((e) => eventKind(e) === "reopen");
  const reopenWhy = reopen ? String(reopen.data?.reason ?? reopen.text).replace(/[`*]/g, "") : "";
  const pid = encodeURIComponent(plate.id);
  const sample = plate.source === "fixture";
  const dl = (u?: string) => (u && !(sample && !u.endsWith(".py")) ? u : undefined);
  const keyOk = teacherKeyOk(key);
  const waiting = plate.state === "awaiting_approval" && Boolean(isLatest);
  const locked = waiting && !plate.demo && !sample && !keyOk;
  const canDecide = waiting && !locked;
  const extra = plate as unknown as { needs_human?: string; ask?: string; board?: { gate?: { step?: string } } };
  const gateStep = extra.board?.gate?.step;
  type Dec = { kind: "approved" | "sent_back"; by?: string; note?: string; v?: number; t?: string; rule?: string };
  const rawP = plate as unknown as { approved?: Omit<Dec, "kind">; sent_back?: (Omit<Dec, "kind" | "rule"> & { rule?: unknown })[] };
  const ruleId = (r: unknown) => (typeof r === "string" ? r : r && typeof r === "object" ? String((r as { id?: string }).id ?? "") : "") || undefined;
  const regression = [...plate.events].reverse().find((e) => /rule_regression/i.test(e.type) && /FAILS|fails/.test(e.text));
  const regressionLive = regression && plate.events.indexOf(regression) > plate.events.findLastIndex((e) => eventKind(e) === "approve" || (eventKind(e) === "evidence" && /PASS/.test(`${e.data?.verdict ?? ""}`)));
  const decisions: Dec[] = [
    ...(Array.isArray(rawP.sent_back) ? rawP.sent_back.map((d) => ({ ...d, kind: "sent_back" as const, rule: ruleId(d.rule) })) : []),
    ...(rawP.approved && typeof rawP.approved === "object" ? [{ ...rawP.approved, kind: "approved" as const, rule: undefined }] : []),
  ];
  const live = !["published", "described"].includes(plate.state);

  return (
    <div className="wrap plate-page">
      {live ? <AutoRefresh every={5000} /> : null}
      <header className="plate-head">
        <nav className="crumbs" aria-label="Breadcrumb">
          <Link href="/library">Library</Link><span aria-hidden="true">/</span>
          <span>{ws?.title ?? plate.wsId ?? "Worksheet"}</span>
        </nav>
        <h1>{plate.title}</h1>
        <div className="row">
          <StateChip plate={plate} />
          {ev ? <StatusChip status={ev.verdict}>v{cur!.v} {ev.verdict} · {passed}/{ev.checks.length} checks</StatusChip> : null}
          {plate.kind ? <span className="chip">{plate.kind.replace(/_/g, " ")}</span> : null}
          <Link className="btn sm" href={`/trace/${pid}`}>Board trace <span aria-hidden="true">→</span></Link>
        </div>
        {sample ? <div style={{ justifySelf: "start" }}><SampleBanner /></div> : null}
        {plate.demo ? (
          <div className="status row" role="note" style={{ justifyContent: "space-between" }}>
            <span><strong>Demo copy: you are the teacher.</strong> Your decision is recorded on this copy as “tvi (visitor)”. It never reaches the real Board or the real rules.</span>
            <span className="row"><Link className="btn sm" href="/demo">About the demo</Link>{plate.state !== "awaiting_approval" ? <ResetDemo /> : null}</span>
          </div>
        ) : null}
      </header>

      {cur ? (
        <Decision plateId={plate.id} version={cur.v} canDecide={canDecide} verdict={ev?.verdict} teacherKey={keyOk ? key : undefined}>
          <div className="stack" style={{ ["--gap" as string]: "4px" }}>
            <h2 id="decide-title" style={{ fontSize: "1.35rem" }}>This plate is waiting for you</h2>
            <p className="muted clamp3">{ev?.summary ?? "Compare it with the original, check the evidence below, then decide."}</p>
          </div>
          {gateStep === "inspect" ? <p className="status err"><strong>The factory stopped and asked you.</strong> {extra.needs_human ? `${extra.needs_human.replace(/\.$/, "")}. ` : "Not every check passes after its redraws. "}Approving now is your override.</p> : null}
          {gateStep === "triage" && extra.ask ? <p className="status"><strong>Triage has a question for you:</strong> {extra.ask}</p> : null}
        </Decision>
      ) : null}

      {locked ? (
        <div className="glass pad stack" role="note" style={{ marginBottom: 18 }}>
          <strong>This plate is waiting for its teacher.</strong>
          <p className="muted">Teacher actions are locked on real plates. Try the gate yourself on the demo copy.</p>
          <div><Link className="btn sm" href="/demo">Open the demo copy <span aria-hidden="true">→</span></Link></div>
        </div>
      ) : null}

      {regression && regressionLive ? (
        <div className="status err" role="note" style={{ marginBottom: 18 }}>
          <strong>A rule a teacher taught later now fails on this plate.</strong>{" "}
          {regression.text.replace(/[`*]/g, "").replace(/^Regression sweep:\s*/i, "").slice(0, 420)} <Link href="/rules">See the rule and its sweep</Link>
        </div>
      ) : null}

      {decisions.length ? (
        <section className="stack" aria-label="Teacher decisions on this plate" style={{ marginBottom: 18, ["--gap" as string]: "8px" }}>
          {decisions.map((d, i) => (
            <div key={i} className={`status ${d.kind === "approved" ? "ok" : ""}`} style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              <RoleChip role={d.by ?? "tvi"} />
              <span>
                <strong>{d.kind === "approved" ? `Approved v${d.v ?? ""}` : `Sent back v${d.v ?? ""}`}</strong>
                {d.note ? <> with the note “{d.note}”</> : null}
                {d.rule ? <>. The note became <Link href={`/rules#rule-${d.rule.replace(/\D/g, "")}`}>learned rule {d.rule}</Link></> : null}
                {d.t ? <span className="muted"> · {fmtTime(d.t)}</span> : null}
              </span>
            </div>
          ))}
        </section>
      ) : null}

      {plate.state === "described" && !cur ? (
        <section className="compare" aria-label="Original and description">
          <div className="glass pane">
            <div className="pane-head"><span className="pane-title">Original figure</span></div>
            <div className="stage">{plate.original_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={plate.original_url} alt={`Original figure from the worksheet: ${plate.title}`} />
            ) : null}</div>
          </div>
          <div className="glass pad stack">
            <h2>Described in words, not embossed</h2>
            <p className="lede">{plate.description ?? "Triage decided this figure carries no structure worth feeling."}</p>
            {triage?.reason ? <p><span className="chip info">Triage: {triage.decision ?? "DESCRIBE"}</span> <span className="muted">{triage.reason}</span></p> : null}
            <p className="muted">Tactile-graphics practice is to describe pictures like this rather than emboss them. A plate that says nothing under a fingertip only costs the student time.</p>
          </div>
        </section>
      ) : (
        <section className="compare" aria-label="Original and tactile plate, side by side">
          <div className="glass pane">
            <div className="pane-head"><span className="pane-title">Original figure</span><span className="muted" style={{ fontSize: "0.86rem" }}>as printed on the worksheet</span></div>
            <div className="stage">{plate.original_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={plate.original_url} alt={`Original figure from the worksheet: ${plate.title}`} />
            ) : <p className="empty fill">No original image stored.</p>}</div>
            {triage?.decision ? <p style={{ fontSize: "0.9rem", paddingInline: 4 }}><span className="chip info">Triage: {triage.decision}</span> <span className="muted">{triage.reason}</span></p> : null}
            {plate.description ? <p className="muted" style={{ fontSize: "0.9rem", paddingInline: 4 }}><strong style={{ color: "var(--ink-2)" }}>In words:</strong> {plate.description}</p> : null}
          </div>
          {cur ? (
            <PlateViewer
              title={plate.title} version={cur.v} previewUrl={cur.preview_url} fingertipUrl={cur.fingertip_url} stlUrl={cur.stl_url}
              labels={labels} initialMode={view === "3d" ? "3d" : view === "fingertip" ? "fingertip" : "plate"} mm={plate.plate_mm} emboss={needsEmboss(cur.preview_url)}
              verified={ev?.checks.find((c) => c.id === "braille_readback")?.status === "PASS"}
            />
          ) : (
            <div className="glass pad stack" style={{ alignContent: "center", minHeight: 280 }}>
              <h2>The plate is being made</h2>
              <p><span className="chip info">{STATE_LABEL[plate.state] ?? plate.state}</span></p>
              <p className="muted">The tracer is writing <span className="mono">figure.py</span> for this figure. This page updates by itself when the first version is built.</p>
              <Link className="btn sm" href={`/trace/${pid}`} style={{ justifySelf: "start" }}>Watch the Board trace</Link>
            </div>
          )}
        </section>
      )}

      {versions.length ? (
        <section className="section" aria-labelledby="ver-title" style={{ paddingBottom: 0 }}>
          <div className="section-head">
            <h2 id="ver-title">Versions</h2>
            {reopen && versions.length > 1 ? <p className="muted clamp3" style={{ maxWidth: "62ch", fontSize: "0.92rem" }}>The inspector failed a version and the trace task reopened by itself. {reopenWhy.length > 220 ? `${reopenWhy.slice(0, 220)}…` : reopenWhy}</p> : null}
          </div>
          <nav className="versions" aria-label="Plate versions">
            {versions.map((x, i) => (
              <span key={x.v} style={{ display: "contents" }}>
                {i > 0 ? <span className="ver-arrow" aria-hidden="true">→</span> : null}
                <Link className="ver" href={`/plate/${pid}?v=${x.v}${keyOk ? `&key=${encodeURIComponent(key!)}` : ""}`} scroll={false} aria-current={cur?.v === x.v ? "true" : undefined} aria-label={`Version ${x.v}${x.evidence ? `, ${x.evidence.verdict}` : ", not inspected yet"}`}>
                  <span className="row" style={{ justifyContent: "space-between" }}>
                    <strong style={{ fontFamily: "var(--font-display)", fontSize: "1.3rem", fontWeight: 500 }}>v{x.v}</strong>
                    {x.evidence ? <StatusChip status={x.evidence.verdict} /> : <span className="chip info">Inspecting</span>}
                  </span>
                  <span className="muted" style={{ fontSize: "0.8rem" }}>{x.evidence ? `${x.evidence.checks.filter((c) => c.status === "PASS").length}/${x.evidence.checks.length} checks` : "waiting for the inspector"}{x.created ? ` · ${fmtTime(x.created)}` : ""}</span>
                </Link>
              </span>
            ))}
          </nav>
        </section>
      ) : null}

      <FactoryChallenge plate={plate} cur={cur} pid={pid} />

      {cur ? (
        <section className="section" aria-labelledby="ev-title" style={{ paddingBottom: 0 }}>
          <div className="section-head">
            <div className="stack" style={{ ["--gap" as string]: "8px" }}>
              <h2 id="ev-title">Evidence for v{cur.v}</h2>
              {ev ? (
                <div className="ev-verdict">
                  <StatusChip status={ev.verdict} large>{ev.verdict} · {passed} of {ev.checks.length} checks</StatusChip>
                  {ev.summary ? <span className="muted clamp3" style={{ maxWidth: "70ch", fontSize: "0.92rem" }}>{ev.summary}</span> : null}
                </div>
              ) : null}
            </div>
            <p className="muted" style={{ maxWidth: "40ch", fontSize: "0.9rem" }}>Measured by a separate inspector and plain code on the final mesh, not by the agent that drew it.</p>
          </div>
          {ev ? (
            <div className="glass" style={{ overflow: "hidden" }}>
              <EvidenceTable evidence={ev} version={cur.v} />
              {ev.feedback_for_tracer && ev.verdict !== "PASS" ? (
                <div className="pad" style={{ boxShadow: "0 -1px 0 var(--line-2)" }}>
                  <p className="note-label" style={{ marginBottom: 6 }}>Sent to the tracer when the task was reopened</p>
                  <p className="feedback">{ev.feedback_for_tracer.replace(/ \| /g, "\n\n")}</p>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="glass empty">The inspector is measuring this version now. Six checks: Braille read-back, dot geometry, separation, fingertip view, fidelity, printability.</div>
          )}
        </section>
      ) : null}

      {diff ? (
        <section className="section" aria-labelledby="diff-title" style={{ paddingBottom: 0 }}>
          <div className="section-head">
            <div className="stack" style={{ ["--gap" as string]: "6px" }}>
              <h2 id="diff-title">{prev && changed ? `What changed from v${prev.v} to v${cur!.v}` : "The drawing program"}</h2>
              <p className="muted"><span className="mono">figure.py</span> is the artifact the tracer droid writes. The builder runs it in a sandbox to make the PDF, the STL and the Braille.</p>
            </div>
            {changed ? <span className="row"><span className="chip PASS">+{changed.add} lines</span><span className="chip FAIL">−{changed.del} lines</span></span> : null}
          </div>
          <div className="diff" role="region" aria-label={`figure.py${prev && changed ? ` changes from version ${prev.v} to ${cur!.v}` : ""}`} tabIndex={0}>
            {diff.map((d, i) => (
              <div key={i} className={d.op === "+" ? "add" : d.op === "-" ? "del" : undefined}>
                <span aria-hidden="true">{d.op === " " ? "" : d.op}</span>
                <span>{d.op !== " " ? <span className="sr-only">{d.op === "+" ? "added: " : "removed: "}</span> : null}{d.text || " "}</span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {cur ? (
        <section className="section" aria-labelledby="dl-title">
          <div className="section-head">
            <h2 id="dl-title">Print it</h2>
            <p className="muted" style={{ maxWidth: "52ch" }}>The PDF prints 1:1 on swell paper and runs through a fuser: usable in most classrooms tomorrow. The STL fits a 256 mm print bed.</p>
          </div>
          <div className="glass pad spread" style={{ marginBottom: 14 }}>
            <div className="stack" style={{ ["--gap" as string]: "4px", maxWidth: "62ch" }}>
              <h3>Classroom pack</h3>
              <p className="muted" style={{ fontSize: "0.92rem" }}>
                {packable(plate)
                  ? "One ZIP with the swell-paper PDF, the STL, the Braille key, a one-page check sheet and a how-to-make page."
                  : "One ZIP with everything needed to make and check this plate. It unlocks when a teacher approves the plate; unapproved plates are never packed."}
              </p>
            </div>
            <div className="row">
              {packable(plate)
                ? <a className="btn primary" href={`/api/pack/${pid}`}>Download classroom pack</a>
                : <span className="btn" aria-disabled="true" role="link">Pack locked until approved</span>}
              <Link className="btn" href={`/plate/${pid}/sheet`}>Printable check sheet</Link>
            </div>
          </div>
          <div className="downloads">
            <Download href={dl(cur.pdf_url)} code="PDF" title="Swell-paper page" sub="1:1, letter landscape" />
            <Download href={dl(cur.stl_url)} code="STL" title="3D-printable plate" sub="with Braille dots in the mesh" />
            <Download href={dl(cur.brf_url ?? (cur as unknown as { braille_key_url?: string }).braille_key_url ?? cur.braille_url)} code={cur.brf_url ? "BRF" : "KEY"} title="Braille key" sub={cur.brf_url ? "for an embosser or display" : "labels in print and Unicode Braille"} />
            <Download href={sample ? undefined : cur.figure_py_url} code="PY" title="figure.py" sub="the drawing program" />
          </div>
          {sample ? <p className="muted" style={{ marginTop: 10, fontSize: "0.88rem" }}>Downloads are switched off for sample plates; real plates link to the files the factory built.</p> : null}
        </section>
      ) : <div style={{ height: 48 }} />}
    </div>
  );
}

function Download({ href, code, title, sub }: { href?: string; code: string; title: string; sub: string }) {
  return (
    <a className="dl" href={href} aria-disabled={href ? undefined : "true"} tabIndex={href ? undefined : -1} target="_blank" rel="noreferrer">
      <span className="ico" aria-hidden="true">{code}</span>
      <span><b>{title}</b><span>{href ? sub : "not available yet"}</span></span>
    </a>
  );
}
