"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

type State = { kind: "idle" } | { kind: "busy"; text: string } | { kind: "ok"; text: string } | { kind: "err"; text: string };

export function Intake({ sampleThumbs, live }: { sampleThumbs: string[]; live: boolean }) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();

  async function send(body: FormData | { sample: true }, name: string) {
    setState({ kind: "busy", text: `Sending ${name} to the factory…` });
    try {
      const r = await fetch("/api/intake", body instanceof FormData ? { method: "POST", body } : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; message?: string; error?: string };
      if (!r.ok || !j.ok) throw new Error(j.error ?? `The factory did not accept it (${r.status}).`);
      setState({ kind: "ok", text: j.message ?? "Received. Triage is reading the figures now; they appear on the floor below." });
      router.refresh();
      document.getElementById("floor")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (e) {
      setState({ kind: "err", text: e instanceof Error ? e.message : "Something went wrong. Try again." });
    }
  }
  function onFile(f?: File | null) {
    if (!f) return;
    if (f.size > 20 * 1024 * 1024) return setState({ kind: "err", text: "That file is larger than 20 MB. Try a single page or a smaller scan." });
    if (!/^image\/|pdf$/.test(f.type)) return setState({ kind: "err", text: "Use a PDF or an image (PNG, JPG)." });
    const fd = new FormData();
    fd.set("file", f);
    void send(fd, f.name);
  }
  const busy = state.kind === "busy";

  return (
    <div className="stack" style={{ ["--gap" as string]: "14px" }}>
      <div className="intake-grid">
        <label
          className={`drop${over ? " over" : ""}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); onFile(e.dataTransfer.files?.[0]); }}
        >
          <input ref={input} type="file" accept="application/pdf,image/*" disabled={busy} onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} aria-describedby="drop-help" />
          <svg width="34" height="34" viewBox="0 0 34 34" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 4h11l6 6v20H9z" /><path d="M20 4v6h6M17 25V15m-4 4 4-4 4 4" />
          </svg>
          <span style={{ fontWeight: 600, fontSize: "1.05rem" }}>Drop a worksheet here</span>
          <span id="drop-help" className="muted" style={{ fontSize: "0.9rem" }}>PDF or photo, up to 20 MB. Or press Enter to choose a file.</span>
        </label>
        <div className="well pad stack" style={{ alignContent: "center" }}>
          <div className="sample">
            <div className="sheet" aria-hidden="true">
              {sampleThumbs.slice(0, 3).map((s) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={s} src={s} alt="" />
              ))}
            </div>
            <div className="stack" style={{ ["--gap" as string]: "6px" }}>
              <h3>No worksheet to hand?</h3>
              <p className="muted" style={{ fontSize: "0.92rem" }}>Worksheet 1: a function graph, a bar chart, a labelled cell and a clip-art picture.</p>
            </div>
          </div>
          <button type="button" className="btn primary" disabled={busy} onClick={() => send({ sample: true }, "the sample worksheet")}>
            Use the sample worksheet
          </button>
        </div>
      </div>
      <div role="status" aria-live="polite">
        {state.kind !== "idle" ? <p className={`status ${state.kind === "err" ? "err" : state.kind === "ok" ? "ok" : ""}`}>{state.text}</p> : null}
        {state.kind === "idle" && !live ? <p className="muted" style={{ fontSize: "0.86rem" }}>The floor below shows sample plates until the first real worksheet has been processed.</p> : null}
      </div>
    </div>
  );
}
