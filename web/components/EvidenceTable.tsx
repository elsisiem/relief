"use client";
import { useEffect, useRef, useState } from "react";
import type { Evidence } from "@/lib/types";
import { StatusChip } from "./Chips";

export function EvidenceTable({ evidence, version }: { evidence: Evidence; version: number }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState<{ src: string; name: string; measured?: string } | null>(null);
  const show = (o: { src: string; name: string; measured?: string }) => setOpen(o);
  useEffect(() => {
    if (open && dlg.current && !dlg.current.open) dlg.current.showModal();
  }, [open]);
  const passed = evidence.checks.filter((c) => c.status === "PASS").length;
  return (
    <>
      <table className="ev">
        <caption className="sr-only">Evidence for version {version}: {passed} of {evidence.checks.length} checks passed.</caption>
        <thead>
          <tr><th scope="col">Result</th><th scope="col">Check</th><th scope="col">Measured</th><th scope="col">Rule it is held to</th><th scope="col">Overlay</th></tr>
        </thead>
        <tbody>
          {evidence.checks.map((c) => (
            <tr key={c.id} className={c.status}>
              <td className="c-status"><StatusChip status={c.status} /></td>
              <th scope="row" className="check c-name" style={{ textAlign: "left", padding: undefined }}>{c.name || c.id}</th>
              <td className="measured c-measured">{c.measured ?? "–"}</td>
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
          ))}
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
