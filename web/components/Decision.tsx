"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type Result = { kind: "approved"; message: string; demo?: boolean } | { kind: "sent"; message: string; rule?: { n: number; text: string; id?: string } } | null;

export function Decision({ plateId, version, canDecide, verdict, teacherKey, children }: { plateId: string; version: number; canDecide: boolean; verdict?: string | null; teacherKey?: string; children?: React.ReactNode }) {
  const [mode, setMode] = useState<"idle" | "note">("idle");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<Result>(null);
  const router = useRouter();

  async function post(path: string, body: Record<string, unknown>) {
    setBusy(true); setErr(null);
    try {
      const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(teacherKey ? { ...body, key: teacherKey } : body) });
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; demo?: boolean; error?: string; message?: string; rule?: { n: number; text: string; id?: string } };
      if (!r.ok || !j.ok) throw new Error(j.error ?? `Could not reach the Board (${r.status}). Nothing was changed; try again.`);
      setResult(path.includes("approve") ? { kind: "approved", message: j.message ?? "Approved.", demo: j.demo } : { kind: "sent", message: j.message ?? "Sent back.", rule: j.rule });
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong. Nothing was changed.");
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    return (
      <section className="glass pad stack" aria-label="Your decision" style={{ marginBottom: 18 }}>
      <div className="learned" role="status">
        {result.kind === "approved" ? (
          <>
            <strong>{result.demo ? "Approved (demo copy, not published)." : "Approved. The plate is being published to the library."}</strong>
            <span className="muted">{result.message}</span>
          </>
        ) : (
          <>
            <strong>Sent back to the tracer{result.rule ? `. Your note became ${result.rule.id?.startsWith("D") ? "demo rule" : "learned rule"} ${result.rule.id ?? `#${result.rule.n}`}` : ""}.</strong>
            {result.rule ? <span>“{result.rule.text}”</span> : null}
            <span className="muted">{result.message} <Link href="/rules">See all learned rules</Link></span>
          </>
        )}
      </div>
      </section>
    );
  }
  if (!canDecide) return null;

  return (
    <section className="glass pad stack decide-dock" id="decide" aria-labelledby="decide-title" style={{ marginBottom: 18 }}>
    {children}
    <div className="decision">
      {mode === "idle" ? (
        <div className="row" style={{ ["--gap" as string]: "12px" }}>
          <button type="button" className="btn approve" disabled={busy} onClick={() => post("/api/approve", { plateId, v: version })}>
            <svg width="16" height="16" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2.5 6.5 5 9l4.5-5.5" /></svg>
            {busy ? "Approving…" : `Approve v${version}`}
          </button>
          <button type="button" className="btn" disabled={busy} onClick={() => setMode("note")}><span>Send back<span className="dock-hide"> with a note</span></span></button>
          {verdict && verdict !== "PASS" ? <span className="muted dock-hide" style={{ fontSize: "0.88rem" }}>This version did not pass every check. You can still approve it; that is your call.</span> : null}
        </div>
      ) : (
        <form className="stack" style={{ ["--gap" as string]: "10px" }} onSubmit={(e) => { e.preventDefault(); if (note.trim().length >= 4) void post("/api/sendback", { plateId, v: version, note: note.trim() }); }}>
          <label htmlFor="sb-note" style={{ fontWeight: 600 }}>What should change?</label>
          <textarea id="sb-note" value={note} onChange={(e) => setNote(e.target.value)} required minLength={4} maxLength={600} autoFocus placeholder="For example: put the key in the top-right corner; he always looks for it there." aria-describedby="sb-help" />
          <p id="sb-help" className="muted" style={{ fontSize: "0.88rem" }}>The tracer redraws this plate with your note, and the note is saved as a rule the factory follows on every later plate.</p>
          <div className="row">
            <button type="submit" className="btn primary" disabled={busy || note.trim().length < 4}>{busy ? "Sending…" : "Send back"}</button>
            <button type="button" className="btn ghost" disabled={busy} onClick={() => setMode("idle")}>Cancel</button>
          </div>
        </form>
      )}
      {err ? <p className="status err" role="alert">{err}</p> : null}
    </div>
    </section>
  );
}
