import type { Plate, Status } from "@/lib/types";
import { STATE_LABEL, roleKey, roleLabel } from "@/lib/derive";

const ICON: Record<Status, React.ReactNode> = {
  PASS: <path d="M2.5 6.5 5 9l4.5-5.5" />,
  FAIL: <path d="M3 3l6 6M9 3 3 9" />,
  BLOCKED: <path d="M4 2.5v7M8 2.5v7" />,
};
const WORD: Record<Status, string> = { PASS: "Pass", FAIL: "Fail", BLOCKED: "Blocked" };

export function StatusChip({ status, large, children }: { status: Status; large?: boolean; children?: React.ReactNode }) {
  const s = (["PASS", "FAIL", "BLOCKED"] as const).includes(status) ? status : "BLOCKED";
  return (
    <span className={`chip ${s}${large ? " lg" : ""}`}>
      <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICON[s]}</svg>
      {children ?? WORD[s]}
    </span>
  );
}

const CODE: Record<string, string> = { intake: "In", triage: "Tg", tracer: "Tr", transcriber: "Br", builder: "Bu", inspector: "Ix", tvi: "TV", publisher: "Pb", factory: "Fx", system: "··" };

export function RoleChip({ role, verb }: { role: string; verb?: string }) {
  const k = roleKey(role);
  return (
    <span className={`role ${k}`}>
      <i aria-hidden="true">{CODE[k] ?? "··"}</i>
      {roleLabel(role)}
      {verb ? <span style={{ fontWeight: 450, opacity: 0.85 }}> {verb}</span> : null}
    </span>
  );
}

export function StateChip({ plate }: { plate: Plate }) {
  const s = plate.state;
  const cls = s === "published" || s === "approved" ? "PASS" : s === "reopened" || s === "sent_back" ? "FAIL" : s === "awaiting_approval" ? "BLOCKED" : s === "described" ? "" : "info";
  return <span className={`chip ${cls}`}>{STATE_LABEL[s] ?? s}</span>;
}
