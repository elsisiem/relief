import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getPlate } from "@/lib/data";
import { eventKind, fmtCredits, fmtDuration, fmtTime, latest, roleLabel, traceSummary } from "@/lib/derive";
import type { PlateEvent, Status } from "@/lib/types";
import { AutoRefresh } from "@/components/AutoRefresh";
import { RoleChip, StateChip, StatusChip } from "@/components/Chips";
import { ReliefArt } from "@/components/ReliefArt";
import { needsEmboss } from "@/components/PlateThumb";
import { SampleBanner } from "@/components/SampleBanner";
import { Md } from "@/components/Md";
import { FactoryFiles } from "@/components/FactoryFiles";
import { BoardChallenge } from "@/components/Challenges";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { plate } = await getPlate((await params).id);
  return { title: plate ? `Board trace: ${plate.title}` : "Trace not found" };
}

const KIND: Record<string, string> = {
  claim: "Claim", handoff: "Handoff", reopen: "Reopened", evidence: "Evidence", approve: "Approved", sendback: "Sent back",
  block: "Waiting for a person", publish: "Published", artifact: "Artifact", decision: "Triage decision", created: "Created", rule: "Learned rule",
  fail: "Check failed", done: "Done", note: "Note",
};
const SLIM = new Set(["created", "claim", "note", "done"]);
const shortTask = (id: string) => id.replace(/^msg_/, "").replace(/-.*$/, "").slice(0, 10);
const kfmt = fmtCredits;
const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
const verdictIn = (e: PlateEvent): Status | undefined => {
  const d = str(e.data?.verdict) ?? /\b(PASS|FAIL|BLOCKED)\b/.exec(e.text)?.[1];
  return d === "PASS" || d === "FAIL" || d === "BLOCKED" ? d : undefined;
};

export default async function TracePage({ params }: Props) {
  const { plate } = await getPlate((await params).id);
  if (!plate) notFound();
  const s = traceSummary(plate);
  const v = latest(plate);
  const pid = encodeURIComponent(plate.id);
  const boardUrl = str(plate.board?.url) ?? str((plate.board as Record<string, unknown> | undefined)?.plan_url) ?? str((plate.board as Record<string, unknown> | undefined)?.thread_url);
  const taskUrls = (plate.board as Record<string, unknown> | undefined)?.task_urls as Record<string, string> | undefined;
  const roleOfTask: Record<string, string> = Object.fromEntries(Object.entries(plate.board?.tasks ?? {}).map(([k, id]) => [String(id), k]));
  for (const h of ((plate.board as Record<string, unknown> | undefined)?.history as { id?: string; step?: string; v?: number }[] | undefined) ?? []) {
    if (h?.id && h.step) roleOfTask[h.id] = `${h.step}${h.v ? ` v${h.v}` : ""}`;
  }
  const channel = str((plate.board as Record<string, unknown> | undefined)?.channel);
  const live = !["published", "described"].includes(plate.state);
  // fold runs of "Board task created" into one row so the plan reads as one step
  type Row = { e: PlateEvent; group?: PlateEvent[] };
  const rows: Row[] = [];
  for (const e of plate.events) {
    const prev = rows[rows.length - 1];
    if (e.type === "task_created" && prev?.e.type === "task_created" && Math.abs(+new Date(e.t) - +new Date(prev.e.t)) < 5000) (prev.group ??= [prev.e]).push(e);
    else rows.push({ e });
  }

  return (
    <div className="wrap">
      {live ? <AutoRefresh every={4000} /> : null}
      <header className="plate-head">
        <nav className="crumbs" aria-label="Breadcrumb">
          <Link href="/library">Library</Link><span aria-hidden="true">/</span>
          <Link href={`/plate/${pid}`}>{plate.title}</Link><span aria-hidden="true">/</span><span>Board trace</span>
        </nav>
        <h1>{plate.title}</h1>
        <p className="muted">The Board trace for this plate. Public, no sign-in.</p>
        <div className="row">
          <StateChip plate={plate} />
          {v?.evidence ? <StatusChip status={v.evidence.verdict}>v{v.v} {v.evidence.verdict}</StatusChip> : null}
          {plate.board?.plan ? <span className="task-id" title="Board plan">plan {String(plate.board.plan)}</span> : null}
          {channel ? <span className="task-id" title="Board channel">#{channel}</span> : null}
          {boardUrl ? <a className="btn sm" href={boardUrl} target="_blank" rel="noreferrer">Open the Board thread <span aria-hidden="true">↗</span></a> : null}
          <Link className="btn sm" href={`/plate/${pid}`}>Open the plate</Link>
        </div>
        {plate.source === "fixture" ? <div style={{ justifySelf: "start" }}><SampleBanner /></div> : null}
      </header>

      <BoardChallenge plate={plate} />

      <section className="glass summary" aria-label="Trace summary">
        <div><b className="num">{fmtDuration(s.ms)}</b><span>{s.approved ? "from intake to approval" : "since intake, so far"}</span></div>
        <div><b className="num">{s.loops}</b><span>{s.loops === 1 ? "reopen loop" : "reopen loops"} (inspector sent it back)</span></div>
        <div><b className="num">{s.events}</b><span>Board events by {s.roles.length} named roles</span></div>
        <div><b className="num">{plate.versions.length}</b><span>{plate.versions.length === 1 ? "version built" : "versions built"}</span></div>
        {s.cost != null ? <div><b className="num">${s.cost.toFixed(s.cost < 1 ? 3 : 2)}</b><span>AI Gateway spend</span></div> : null}
        {s.credits != null ? <div><b className="num">{kfmt(s.credits)}</b><span>Factory credits across {s.droidRuns} droid runs ({fmtDuration(s.droidMs)} of droid time)</span></div> : null}
        {s.models.length ? <div><b style={{ fontSize: "1.05rem", fontFamily: "var(--font-mono)", lineHeight: 1.4 }}>{s.models.join(", ")}</b><span>models used</span></div> : null}
      </section>

      <section className="section trace-grid compact" aria-labelledby="tl-title">
        <div>
          <h2 id="tl-title" style={{ marginBottom: 20 }}>Every event, in order</h2>
          {plate.events.length ? (
            <ol className="tl">
              {rows.map(({ e, group }, i) => {
                const k = eventKind(e);
                if (group) {
                  return (
                    <li key={i} className="k-created slim">
                      <span className="node" aria-hidden="true" />
                      <div className="tl-card">
                        <time className="mono muted" dateTime={e.t}>{fmtTime(e.t)}</time>
                        <RoleChip role={e.actor} />
                        <span>{group.length} linked Board tasks created, each waiting on the one before:</span>
                        {group.map((g, j) => (
                          <span key={j} className="task-id" title={`${g.text} · ${g.board_task ?? ""}`}>{String(g.data?.step ?? g.text.replace(/^.*created: /, "").split(" ")[0])}{g.data?.v ? ` v${g.data.v}` : ""} · {g.board_task ? shortTask(g.board_task) : ""}</span>
                        ))}
                      </div>
                    </li>
                  );
                }
                const slim = SLIM.has(k);
                const verdict = k === "evidence" || k === "fail" ? verdictIn(e) : undefined;
                const overlay = str(e.data?.overlay) ?? str(e.data?.overlay_url) ?? str(e.data?.image);
                const overlays = [...(Array.isArray(e.data?.overlays) ? (e.data!.overlays as unknown[]).filter((o): o is string => typeof o === "string") : []), ...(overlay ? [overlay] : [])].slice(0, 6);
                const taskStep = e.board_task ? roleOfTask[e.board_task] : undefined;
                const taskHref = e.board_task ? str(e.data?.task_url) ?? str(e.data?.url) ?? taskUrls?.[taskStep ?? ""] : undefined;
                const ver = e.data?.v ?? e.data?.version;
                const task = e.board_task ? (
                  taskHref ? <a className="task-id" href={taskHref} target="_blank" rel="noreferrer" title={`Board task ${e.board_task}`}>{taskStep ? `${taskStep} · ` : ""}{shortTask(e.board_task)}</a>
                    : <span className="task-id" title={`Board task ${e.board_task}`}>{taskStep ? `${taskStep} · ` : ""}{shortTask(e.board_task)}</span>
                ) : null;
                if (slim) {
                  return (
                    <li key={i} className={`k-${k} slim`}>
                      <span className="node" aria-hidden="true" />
                      <div className="tl-card">
                        <time className="mono muted" dateTime={e.t}>{fmtTime(e.t)}</time>
                        <RoleChip role={e.actor} />
                        <span style={{ overflowWrap: "anywhere", minWidth: 0 }}>{e.text.replace(/[`*]/g, "")}</span>
                        {task}
                      </div>
                    </li>
                  );
                }
                const regression = /regression/i.test(e.type);
                const kindLabel = k === "rule" && e.type !== "rule_learned" ? e.type.replace(/_/g, " ") : KIND[k] ?? e.type;
                return (
                  <li key={i} className={regression ? "k-fail" : `k-${k}`}>
                    <span className="node" aria-hidden="true" />
                    <div className="tl-card glass">
                      <div className="tl-meta">
                        <time dateTime={e.t}>{fmtTime(e.t)}</time>
                        <RoleChip role={e.actor} />
                        <span className="tl-kind">{kindLabel}</span>
                        {verdict ? <StatusChip status={verdict} /> : null}
                        {task}
                      </div>
                      <Md text={e.text} />
                      {k === "handoff" && str(e.data?.to) ? <p className="row muted" style={{ fontSize: "0.86rem" }}><RoleChip role={e.actor} /> <span aria-hidden="true">→</span><span className="sr-only">hands off to</span> <RoleChip role={String(e.data!.to)} /></p> : null}
                      {(k === "reopen" || k === "fail") && overlays.length ? (
                        <div className="stack" style={{ ["--gap" as string]: "6px" }}>
                          <p className="note-label" style={{ color: "var(--fail)" }}>Failing overlays attached to the task</p>
                          <div className="overlays">
                            {overlays.map((o) => (
                              <a key={o} href={o} target="_blank" rel="noreferrer">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={o} alt={`Inspector overlay: ${o.split("/").pop()?.replace(/overlay_|\.\w+$/g, "").replace(/_/g, " ")}`} loading="lazy" />
                              </a>
                            ))}
                          </div>
                        </div>
                      ) : null}
                      {(k === "evidence" || k === "fail" || (k === "artifact" && ver != null)) && plate.versions.some((x) => String(x.v) === String(ver)) ? (
                        <Link href={`/plate/${pid}?v=${ver}`} style={{ fontSize: "0.88rem" }}>{k === "artifact" ? `Open v${ver}` : `Open the evidence table for v${ver}`}</Link>
                      ) : null}
                      {k === "approve" || k === "sendback" ? <p className="muted" style={{ fontSize: "0.86rem" }}>Decided by {roleLabel(e.actor)}, a person.</p> : null}
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : <div className="glass empty">No Board events recorded yet.</div>}
        </div>
        <div className="trace-side" role="group" aria-label="The figure this trace is about">
          {plate.original_url ? (
            <figure className="sheet" style={{ margin: 0 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={plate.original_url} alt={`Original figure: ${plate.title}`} />
              <figcaption className="muted" style={{ padding: "8px 12px", fontSize: "0.8rem", color: "#4a443b" }}>Original</figcaption>
            </figure>
          ) : null}
          {v?.preview_url ? (
            <figure className="sheet" style={{ margin: 0 }}>
              {needsEmboss(v.preview_url) ? <ReliefArt src={v.preview_url} alt={`Tactile plate v${v.v}`} mm={plate.plate_mm} /> : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={v.preview_url} alt={`Tactile plate v${v.v}`} />
              )}
              <figcaption style={{ padding: "8px 12px", fontSize: "0.8rem", color: "#4a443b" }}>Plate v{v.v}</figcaption>
            </figure>
          ) : null}
          {v?.fingertip_url ? (
            <figure className="sheet" style={{ margin: 0 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={v.fingertip_url} alt={`Fingertip-resolution view of plate v${v.v}`} />
              <figcaption style={{ padding: "8px 12px", fontSize: "0.8rem", color: "#4a443b" }}>Fingertip view</figcaption>
            </figure>
          ) : null}
        </div>
      </section>
      <FactoryFiles />
    </div>
  );
}
