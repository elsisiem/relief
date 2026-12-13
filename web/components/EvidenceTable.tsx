"use client";
import { useEffect, useRef, useState } from "react";
import type { Check, Evidence } from "@/lib/types";
import { StatusChip } from "./Chips";

export function EvidenceTable({ evidence, version }: { evidence: Evidence; version: number }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState<{ src: string; name: string; measured?: string } | null>(null);
  const show = (o: { src: string; name: string; measured?: string }) => setOpen(o);
  useEffect(() => {
    if (open && dlg.current && !dlg.current.open) dlg.current.showModal();
  }, [open]);
  const passed = evidence.checks.filter((c) => c.status === "PASS").length;
  const isLearned = (c: Check) => /^rule_/i.test(c.id) || /learned/i.test(String(c.group ?? ""));
  const standard = evidence.checks.filter((c) => !isLearned(c));
  const learned = evidence.checks.filter(isLearned);
  const renderRow = (c: Check) => (
            <tr key={c.id} className={c.status}>
              <td className="c-status"><StatusChip status={c.status} /></td>
              <th scope="row" className="check c-name" style={{ textAlign: "left", padding: undefined }}>{c.name || c.id}</th>
              <td className="measured c-measured">{c.applicable === false ? <span className="muted">Does not apply to this plate. </span> : null}{c.measured ?? "–"}</td>
              <td className="cite c-rule">{c.rule ?? "–"}</td>
              <td className="c-img">
                {c.image ? (
                  <button type="button" className="ev-thumb" onClick={() => show({ src: c.image!, name: c.name || c.id, measured: c.measured })} aria-label={`Open the overlay image for: ${c.name || c.id}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={c.image} alt="" loading="lazy" />
                  </button>
                ) : <span className="muted" aria-hidden="true">–</span>}
              </td>
            </tr>
  );
  return (
    <>
      <table className="ev">
        <caption className="sr-only">Evidence for version {version}: {passed} of {evidence.checks.length} checks passed.</caption>
        <thead>
          <tr><th scope="col">Result</th><th scope="col">Check</th><th scope="col">Measured</th><th scope="col">Rule it is held to</th><th scope="col">Overlay</th></tr>
        </thead>
        <tbody>
          {standard.map(renderRow)}
          {learned.length ? (
            <tr className="ev-group"><th scope="colgroup" colSpan={5}>Learned rules: checks compiled from a teacher’s send-back notes</th></tr>
          ) : null}
          {learned.map(renderRow)}
        </tbody>
      </table>
      <dialog ref={dlg} className="lightbox" onClose={() => setOpen(null)} onClick={(e) => { if (e.target === dlg.current) dlg.current?.close(); }} aria-label={open ? `Overlay: ${open.name}` : "Overlay"}>
        {open ? (
          <figure>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={open.src} alt={`Inspector overlay for ${open.name}${open.measured ? `: ${open.measured}` : ""}`} />
            <figcaption>
              <span><strong>{open.name}</strong>{open.measured ? <span className="mono"> · {open.measured}</span> : null}</span>
              <button type="button" className="btn sm" onClick={() => dlg.current?.close()} autoFocus>Close</button>
            </figcaption>
          </figure>
        ) : null}
      </dialog>
    </>
  );
}
