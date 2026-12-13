import Link from "next/link";
import type { Plate } from "@/lib/types";
import { STAGES, STAGE_ROLE, eventKind, latest, roleKey, stageOf } from "@/lib/derive";
import { RoleChip, StateChip, StatusChip } from "./Chips";
import { PlateThumb } from "./PlateThumb";

const VERB: Record<string, string> = {
  triage: "is deciding", trace: "is drawing", braille: "is transcribing", build: "is building",
  inspect: "is measuring", approve: "to review", publish: "is publishing",
};

function describe(p: Plate) {
  const s = stageOf(p);
  const v = latest(p);
  const verdict = v?.evidence?.verdict;
  if (p.state === "published") return `Published. Version ${v?.v ?? 1}${verdict ? `, ${verdict.toLowerCase()}` : ""}.`;
  if (p.state === "described") return "Triage decided to describe this figure in words instead of embossing it.";
  const stage = STAGES[s.active];
  return `Stage ${s.active + 1} of 7, ${stage}. ${s.note === "reopened" ? "Reopened by the inspector. " : ""}${v ? `Version ${v.v}${verdict ? `, ${verdict.toLowerCase()}` : ""}.` : ""}`;
}

export function FactoryFloor({ plates }: { plates: Plate[] }) {
  if (!plates.length) return <div className="glass empty">No plates on the floor yet. Drop a worksheet to start.</div>;
  return (
    <div className="glass floor" role="list" aria-label="Plates moving through the factory">
      <div className="floor-head" aria-hidden="true">
        <span>Figure</span>
        <div className="stations">{STAGES.map((s) => <span key={s}>{s}</span>)}</div>
        <span>Now</span>
      </div>
      {plates.map((p) => {
        const s = stageOf(p);
        const v = latest(p);
        const loops = Math.max(Number((p as unknown as { loops?: number }).loops) || 0, p.events.filter((e) => eventKind(e) === "reopen").length);
        const brailleBusy = p.state === "tracing" && p.events.some((e) => roleKey(e.actor) === "transcriber" && eventKind(e) === "claim") && !p.events.some((e) => roleKey(e.actor) === "transcriber" && eventKind(e) === "artifact");
        const claimer = [...p.events].reverse().find((e) => eventKind(e) === "claim")?.actor;
        const stage = STAGES[Math.min(s.active, STAGES.length - 1)];
        return (
          <Link key={p.id} href={`/plate/${encodeURIComponent(p.id)}`} className="lane" role="listitem" aria-label={`${p.title}. ${describe(p)}`}>
            <div className="lane-id">
              <div className="thumb"><PlateThumb plate={p} /></div>
              <div style={{ minWidth: 0 }}>
                <div className="lane-title">{p.title}</div>
                <div className="lane-sub">{(p.kind ?? "figure").replace(/_/g, " ")}{v ? ` · v${v.v}` : ""}{loops ? ` · ${loops} reopen${loops > 1 ? "s" : ""}` : ""}</div>
              </div>
            </div>
            <div className="stations" aria-hidden="true">
              {STAGES.map((st, i) => {
                const described = s.note === "described";
                const done = described ? i === 0 : s.done || i < s.active;
                const active = !s.done && (i === s.active || (brailleBusy && st === "braille"));
                const cls = ["station", done && !active ? "done" : "", active ? "active" : "", described && i > 0 ? "skipped" : "",
                  active && (s.note === "reopened" || s.note === "sent_back") ? "warn" : "", active && st === "approve" ? "wait" : ""].filter(Boolean).join(" ");
                return <div key={st} className={cls} title={`${st}: ${STAGE_ROLE[st]}`}><span className="dot" /></div>;
              })}
            </div>
            <div className="lane-state">
              {p.state === "published" ? (
                <StatusChip status="PASS">Published</StatusChip>
              ) : p.state === "described" ? (
                <span className="chip">Described in words</span>
              ) : p.state === "awaiting_approval" ? (
                <><span className="chip BLOCKED">Needs your review</span>{v?.evidence ? <StatusChip status={v.evidence.verdict}>v{v.v} {v.evidence.verdict}</StatusChip> : null}</>
              ) : (
                <>
                  <RoleChip role={s.active === STAGES.indexOf("trace") && claimer && roleKey(claimer) === "tracer" ? "tracer" : s.role} verb={VERB[stage]} />
                  {s.note === "reopened" || (loops > 0 && v?.evidence?.verdict === "FAIL") ? <StatusChip status="FAIL">v{v?.v ?? 1} failed · redrawing</StatusChip> : s.note === "sent_back" ? <StatusChip status="BLOCKED">Sent back</StatusChip> : <StateChip plate={p} />}
                </>
              )}
            </div>
          </Link>
        );
      })}
    </div>
  );
}
