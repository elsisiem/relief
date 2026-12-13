"use client";
import dynamic from "next/dynamic";
import { useEffect, useId, useState } from "react";
import type { BrailleLabel } from "@/lib/types";
import { Braille, BrailleText } from "./Braille";
import { ReliefArt } from "./ReliefArt";

const StlViewer = dynamic(() => import("./StlViewer"), { ssr: false, loading: () => <p className="viewer-hint">Loading the 3D plate…</p> });

type Mode = "plate" | "fingertip" | "3d";
const MODES: { id: Mode; label: string; help: string }[] = [
  { id: "plate", label: "Plate", help: "The plate as it prints. Braille labels are clickable." },
  { id: "fingertip", label: "Fingertip view", help: "The plate blurred to what a fingertip can resolve (about 2 mm). Shapes that merge here feel like one shape." },
  { id: "3d", label: "3D", help: "The printable mesh under a low raking light. Drag to orbit, pinch or scroll to zoom." },
];

export function PlateViewer({
  title, version, previewUrl, fingertipUrl, stlUrl, labels, mm: mmProp, emboss, verified, initialMode = "plate",
}: {
  title: string; version: number; previewUrl?: string; fingertipUrl?: string; stlUrl?: string;
  labels: BrailleLabel[]; mm?: [number, number]; emboss: boolean; verified: boolean; initialMode?: Mode;
}) {
  const mm: [number, number] = [mmProp?.[0] ?? 250, mmProp?.[1] ?? 180];
  const [mode, setMode] = useState<Mode>(initialMode);
  const [sel, setSel] = useState<number | null>(null);
  const tabs = useId();
  useEffect(() => { setSel(null); }, [version]);
  const chosen = sel != null ? labels[sel] : null;
  const ok = chosen ? chosen.match ?? (chosen.readback != null ? chosen.readback.trim().toLowerCase() === (chosen.onPlate ?? chosen.text).trim().toLowerCase() : verified) : false;
  const hasReadback = chosen ? chosen.readback != null || chosen.match != null || verified : false;

  const onTabKey = (e: React.KeyboardEvent) => {
    const i = MODES.findIndex((m) => m.id === mode);
    const next = e.key === "ArrowRight" ? MODES[(i + 1) % 3] : e.key === "ArrowLeft" ? MODES[(i + 2) % 3] : null;
    if (next) { e.preventDefault(); setMode(next.id); document.getElementById(`${tabs}-${next.id}`)?.focus(); }
  };

  return (
    <section className="glass pane" aria-label={`Tactile plate, version ${version}`}>
      <div className="pane-head">
        <span className="pane-title">Tactile plate <span className="muted mono">v{version}</span></span>
        <div className="seg" role="tablist" aria-label="Plate view" onKeyDown={onTabKey}>
          {MODES.map((m) => (
            <button key={m.id} id={`${tabs}-${m.id}`} role="tab" type="button" aria-selected={mode === m.id} aria-controls={`${tabs}-panel`} tabIndex={mode === m.id ? 0 : -1} onClick={() => setMode(m.id)}>
              {m.label}
            </button>
          ))}
        </div>
      </div>
      <div className="stage" id={`${tabs}-panel`} role="tabpanel" aria-labelledby={`${tabs}-${mode}`} style={{ aspectRatio: `${mm[0]} / ${mm[1]}` }}>
        {mode === "plate" && previewUrl ? (
          <>
            {emboss ? (
              <ReliefArt key={previewUrl} src={previewUrl} alt={`Tactile plate v${version}: ${title}. Raised lines, textures and Braille labels.`} mm={mm} />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={previewUrl} className="fade" src={previewUrl} alt={`Tactile plate v${version}: ${title}. Raised lines, textures and Braille labels.`} />
            )}
            {labels.map((l, i) => {
              const cells = [...(l.braille ?? "")].length || (l.onPlate ?? l.text).length;
              const bb = l.bbox ?? (l.at ? [l.at[0], l.at[1] - 7.5, l.at[0] + cells * 6.2, l.at[1]] as const : null);
              if (!bb) return null;
              return (
                <button
                  key={i} type="button" className="hot" aria-pressed={sel === i}
                  aria-label={`Braille label ${i + 1}: ${l.text}. Show what the inspector read back from the mesh.`}
                  onClick={() => setSel(sel === i ? null : i)}
                  style={{ left: `${(bb[0] / mm[0]) * 100}%`, top: `${((mm[1] - bb[3]) / mm[1]) * 100}%`, width: `calc(${((bb[2] - bb[0]) / mm[0]) * 100}% + 8px)`, height: `calc(${((bb[3] - bb[1]) / mm[1]) * 100}% + 8px)` }}
                />
              );
            })}
          </>
        ) : null}
        {mode === "fingertip" && (fingertipUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={fingertipUrl} className="fade" src={fingertipUrl} alt={`Fingertip-resolution view of plate v${version}: ${title}. Fine detail is blurred to what a fingertip can tell apart.`} />
        ) : <p className="empty fill">No fingertip view for this version yet.</p>)}
        {mode === "3d" ? <StlViewer key={`${stlUrl}-${previewUrl}`} stlUrl={stlUrl} imageUrl={previewUrl} title={title} mm={mm} /> : null}
        {mode === "plate" && !previewUrl ? <p className="empty fill">The builder has not produced this plate yet.</p> : null}
      </div>
      <p className="muted" style={{ fontSize: "0.88rem", paddingInline: 4 }}>{MODES.find((m) => m.id === mode)!.help}</p>

      {labels.length ? (
        <div className="stack" style={{ ["--gap" as string]: "10px" }}>
          <div className="labels" role="group" aria-label="Braille labels on this plate">
            {labels.map((l, i) => (
              <button key={i} type="button" className="label-btn" aria-pressed={sel === i} onClick={() => setSel(sel === i ? null : i)}>
                <Braille text={l.onPlate ?? l.text} braille={l.braille} size={4} decorative />
                <span>{l.text}</span>
              </button>
            ))}
          </div>
          <div aria-live="polite">
            {chosen ? (
              <div className={`readback${hasReadback && !ok ? " bad" : ""}`} key={sel}>
                <Braille text={chosen.onPlate ?? chosen.text} braille={chosen.braille} size={7} />
                <div>
                  {hasReadback ? (
                    <>
                      <div>
                        Read back from the mesh: <strong>{chosen.readback ?? chosen.onPlate ?? chosen.text}</strong>{" "}
                        <span aria-hidden="true">{ok ? "✓" : "✕"}</span>
                        <span className="sr-only">{ok ? "matches the label" : "does not match the label"}</span>
                      </div>
                      <div style={{ fontSize: "0.86rem", opacity: 0.9 }}>
                        {ok ? "The inspector found these dots in the final mesh, grouped them into cells and translated them back. It matches" : "Expected"} “{chosen.onPlate ?? chosen.text}”
                        {chosen.onPlate ? ` (key for “${chosen.text}”)` : ""}. <BrailleText text={chosen.onPlate ?? chosen.text} braille={chosen.braille} />
                      </div>
                    </>
                  ) : (
                    <div>“{chosen.text}” in Braille. <span style={{ opacity: 0.85 }}>The inspector has not read this version back yet.</span></div>
                  )}
                </div>
              </div>
            ) : (
              <p className="muted" style={{ fontSize: "0.88rem", paddingInline: 4 }}>Select a Braille label to see what the inspector read back off the mesh.</p>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}
