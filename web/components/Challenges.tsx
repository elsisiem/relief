import Link from "next/link";
import type { Plate, PlateEvent, Status, Version } from "@/lib/types";
import { fmtCredits, fmtDuration, roleLabel } from "@/lib/derive";
const fmtTime = (t?: string) => (t ? new Date(t).toLocaleTimeString("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit", second: "2-digit" }) + " PT" : "");
import { RoleChip, StatusChip } from "@/components/Chips";

type Droid = { session?: string; model?: string; ms?: number; ok?: boolean; usage?: { factory_credits?: number; num_turns?: number } };
const short = (id?: string) => (id ? id.replace(/^msg_/, "").slice(0, 8) : "");
const firstOf = (evs: PlateEvent[], type: string, actor?: string) => evs.find((e) => e.type === type && (!actor || e.actor === actor));
const lastOf = (evs: PlateEvent[], type: string) => [...evs].reverse().find((e) => e.type === type);
const asStatus = (s: unknown): Status | undefined => (s === "PASS" || s === "FAIL" || s === "BLOCKED" ? s : undefined);

function Code({ children }: { children: string }) {
  return <code className="chal-code">{children}</code>;
}

/** /trace/[id]: one Board task chain, intake to the teacher gate, built from the plate's real events. */
export function BoardChallenge({ plate }: { plate: Plate }) {
  const evs = plate.events;
  const board = (plate.board ?? {}) as { plan?: string; channel?: string; tasks?: Record<string, string> };
  const created = evs.filter((e) => e.type === "task_created");
  const intake = created[0];
  const chain = ["tracer", "transcriber", "builder", "inspector"]
    .map((r) => firstOf(evs, "claimed", r))
    .filter((e): e is PlateEvent => Boolean(e));
  const failed = firstOf(evs, "failed", "inspector");
  const reopened = firstOf(evs, "reopened");
  const evidence = lastOf(evs, "evidence");
  const verdict = asStatus(evidence?.data?.verdict);
  const approved = lastOf(evs, "approved");
  const blocked = [...evs].reverse().find((e) => e.type === "blocked" && e.data?.kind === "approval");
  const sentBack = lastOf(evs, "sent_back");
  if (!intake || !chain.length) return null;

  type Step = { n: string; title: string; body: React.ReactNode; code: string[] };
  const steps: Step[] = [];
  steps.push({
    n: "Intake",
    title: `${created.filter((e) => Math.abs(+new Date(e.t) - +new Date(intake.t)) < 5000).length} linked tasks in one plan`,
    body: (
      <>
        <span className="mono">{fmtTime(intake.t)}</span> · plan <span className="task-id">{board.plan}</span>
        {board.tasks ? <> · tasks {Object.entries(board.tasks).slice(0, 7).map(([k, id]) => <span key={k} className="task-id" title={id}>{k} {short(id)}</span>)}</> : null}
      </>
    ),
    code: [`createTasksInChunks(team.as('intake'), '${board.channel ?? "relief/<ws>"}', plan, { id: '${board.plan ?? "relief-<plate>"}' })`],
  });
  steps.push({
    n: "Claims and handoffs",
    title: chain.map((e) => roleLabel(e.actor)).join(" → "),
    body: (
      <span className="row" style={{ ["--gap" as string]: "6px" }}>
        {chain.map((e, i) => (
          <span key={i} className="row" style={{ ["--gap" as string]: "4px" }}>
            {i ? <span aria-hidden="true">→</span> : null}
            <RoleChip role={e.actor} /> <span className="mono muted">{fmtTime(e.t)}</span>
          </span>
        ))}
      </span>
    ),
    code: [
      "team.as('inspector').tasks.claim({ channel: 'relief/', label: { step: 'inspect' }, lease: 300 })",
      "claim.complete(`plate v${ver.v}: ${urls['plate.pdf']}`)",
      "board tasks claim --ready relief/ --label step=inspect --as inspector",
    ],
  });
  if (failed) {
    steps.push({
      n: "FAIL and reopen",
      title: `Inspector failed v${String(failed.text.match(/FAIL v(\d+)/)?.[1] ?? "1")}${reopened ? ", intake reopened it" : ""}`,
      body: <><span className="mono">{fmtTime(failed.t)}</span> · {failed.text.replace(/[`*]/g, "").split(/;\s|\.\s/)[0].slice(0, 160)}</>,
      code: ["claim.fail(`FAIL v${ver.v}: ${feedback}`)", ...(reopened ? ["team.as('intake').tasks.reopen(inspectId)", "team.as('intake').tasks.needs(inspectId, [newTaskId])"] : [])],
    });
  }
  if (evidence) {
    steps.push({
      n: "Checked result",
      title: `Evidence ${verdict ?? ""}`.trim(),
      body: (
        <>
          <span className="mono">{fmtTime(evidence.t)}</span> · {verdict ? <StatusChip status={verdict} /> : null}{" "}
          {evidence.text.split("\n")[0].replace(/[`*]/g, "")}
        </>
      ),
      code: ["claim.complete(`PASS v${ver.v}: ${summary}`)"],
    });
  }
  if (approved || blocked || sentBack) {
    const last = approved ?? sentBack;
    steps.push({
      n: last ? (approved ? "Approved" : "Sent back") : "Blocked for the teacher",
      title: last ? `${roleLabel(last.actor)}, a person` : "Approve task held for a person (kind approval)",
      body: <><span className="mono">{fmtTime((last ?? blocked)!.t)}</span> · {(last ?? blocked)!.text.replace(/[`*]/g, "")}</>,
      code: last
        ? [approved ? "team.as('tvi').tasks.claim(approveId, { lease: 120 }) → claim.complete(`Approved by ...`)" : "claim.fail(`Sent back by ...`)"]
        : ["claim.block(`Awaiting TVI approval of plate v${ver.v} ...`, { kind: 'approval' })"],
    });
  }

  return (
    <section className="glass chal" aria-labelledby="board-chal">
      <p className="note-label">Vercel Board challenge</p>
      <h2 id="board-chal">One task, end to end</h2>
      <p className="muted">Every step below is a real Board call made by the worker (worker/worker.mjs, worker/intake.mjs), read from this plate&apos;s event log.</p>
      <ol className="chal-steps">
        {steps.map((s, i) => (
          <li key={i}>
            <span className="chal-n">{i + 1}. {s.n}</span>
            <b>{s.title}</b>
            <div className="chal-body">{s.body}</div>
            <div className="chal-codes">{s.code.map((c) => <Code key={c}>{c}</Code>)}</div>
          </li>
        ))}
      </ol>
      <div className="chal-owner">
        <div className="stack" style={{ ["--gap" as string]: "8px" }}>
          <h3>How the owner inspects it</h3>
          <ul>
            <li>This page: every Board event for the plate, in order, with task ids.</li>
            <li>The Board itself, in the browser: <Code>npx @vercel/board inspect</Code></li>
            <li>The channel from a terminal: <Code>{`npx @vercel/board read ${board.channel ?? "relief/<worksheet>"}`}</Code></li>
          </ul>
        </div>
        <a href="/board_real.png" target="_blank" rel="noreferrer" className="chal-shot">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/board_real.png" alt="Screenshot of the real Vercel Board for RELIEF, showing the task threads by role" loading="lazy" />
          <span className="muted">The real Board, screenshot</span>
        </a>
      </div>
    </section>
  );
}

/** /plate/[id]: the tracer droid's artifact and the three layers that validated it. */
export function FactoryChallenge({ plate, cur, pid }: { plate: Plate; cur?: Version; pid: string }) {
  if (!cur) return null;
  const droid = (cur as unknown as { trace?: { droid?: Droid } }).trace?.droid;
  const ev = cur.evidence;
  if (!droid?.session || !ev) return null;
  const review = (ev as unknown as { review?: { verdict?: string; droid?: Droid; checks?: unknown[] } }).review;
  const engine = asStatus((ev as unknown as { engine_verdict?: string }).engine_verdict);
  const learned = ev.checks.filter((c) => /^rule_/i.test(c.id) || /learned/i.test(String((c as { group?: string }).group ?? "")));
  const core = ev.checks.filter((c) => !learned.includes(c));
  const rv = asStatus(review?.verdict);
  const gate = plate.state === "awaiting_approval" ? "Waiting for the teacher's approval" : plate.state === "published" || plate.state === "approved" ? "Approved by the teacher" : undefined;
  const credits = droid.usage?.factory_credits;
  return (
    <section className="glass chal" aria-labelledby="factory-chal">
      <p className="note-label">Factory challenge</p>
      <h2 id="factory-chal">How this artifact was validated</h2>
      <div className="chal-art">
        <div>
          <b>The artifact: <a href={cur.figure_py_url} target="_blank" rel="noreferrer">figure.py v{cur.v}</a></b>
          <p className="muted">Written by the tracer droid (.factory/droids/tracer.md) through <Code>droid exec -o json</Code>. Before upload, the runner checks it imports only relief and math, defines build(p), and parses.</p>
        </div>
        <dl className="chal-dl">
          <div><dt>Session</dt><dd className="mono">{droid.session}</dd></div>
          {droid.model ? <div><dt>Model</dt><dd className="mono">{droid.model}</dd></div> : null}
          {droid.ms ? <div><dt>Time</dt><dd>{fmtDuration(droid.ms)}</dd></div> : null}
          {credits != null ? <div><dt>Factory credits</dt><dd>{fmtCredits(credits)}</dd></div> : null}
        </dl>
      </div>
      <ol className="chal-steps">
        <li>
          <span className="chal-n">a. Deterministic inspector</span>
          <b className="row" style={{ ["--gap" as string]: "6px" }}>python3 -m relief.inspect in a Vercel Sandbox {engine ? <StatusChip status={engine} /> : null}</b>
          <div className="chal-body row" style={{ ["--gap" as string]: "6px" }}>
            {core.map((c) => <StatusChip key={c.id} status={c.status}>{c.name}</StatusChip>)}
          </div>
        </li>
        {review && rv ? (
          <li>
            <span className="chal-n">b. Independent evidence-check droid</span>
            <b className="row" style={{ ["--gap" as string]: "6px" }}>.factory/droids/evidence-check.md <StatusChip status={rv} /></b>
            <div className="chal-body">
              {engine ? (rv === engine ? `Agrees with the engine (${engine}).` : `Disagrees with the engine (engine ${engine}, droid ${rv}).`) : null}
              {review.checks?.length ? ` Re-read ${review.checks.length} checks from the files.` : null}
              {review.droid?.session ? <> Session <span className="mono">{review.droid.session}</span>{review.droid.ms ? `, ${fmtDuration(review.droid.ms)}` : ""}.</> : null}
            </div>
          </li>
        ) : null}
        {learned.length ? (
          <li>
            <span className="chal-n">Learned-rule checks</span>
            <b>{learned.length} rule{learned.length === 1 ? "" : "s"} taught by teachers</b>
            <div className="chal-body row" style={{ ["--gap" as string]: "6px" }}>{learned.map((c) => <StatusChip key={c.id} status={c.status}>{c.name}</StatusChip>)}</div>
          </li>
        ) : null}
        {gate ? (
          <li>
            <span className="chal-n">c. Teacher gate</span>
            <b>{gate}</b>
            <div className="chal-body">A teacher of the visually impaired approves or sends it back. Nothing is published without that step. <Link href={`/trace/${pid}`}>See the Board trace</Link>.</div>
          </li>
        ) : null}
      </ol>
    </section>
  );
}
