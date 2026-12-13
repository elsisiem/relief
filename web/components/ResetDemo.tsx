"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function ResetDemo({ label = "Reset the demo", primary = false, goTo = true }: { label?: string; primary?: boolean; goTo?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const router = useRouter();
  async function reset() {
    setBusy(true); setErr(null);
    try {
      const r = await fetch("/api/demo/reset", { method: "POST", headers: { accept: "application/json" } });
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; id?: string; error?: string };
      if (!r.ok || !j.ok || !j.id) throw new Error(j.error ?? "The demo could not be reset. Try again.");
      if (goTo) router.push(`/plate/${encodeURIComponent(j.id)}`);
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "The demo could not be reset.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <span className="row">
      <button type="button" className={`btn${primary ? " primary" : " sm"}`} onClick={reset} disabled={busy}>{busy ? "Preparing the plate…" : label}</button>
      {err ? <span className="status err" role="alert">{err}</span> : null}
    </span>
  );
}
