"use client";
import { useEffect, useRef, useState } from "react";
import { cellDots, toBraille } from "@/lib/braille";

/**
 * A twin-vision headline: every word is embossed in uncontracted Braille, and its print comes up when a finger
 * or the cursor passes over the dots. The lamp follows the hand, so the dots' shadows turn with it.
 * The sentence is always in the DOM for screen readers; the drawn cells are decoration.
 * Without script, with reduced motion, or after "Show the print", the print is simply there.
 */
export function TouchHeadline({ id, text }: { id: string; text: string }) {
  const h = useRef<HTMLHeadingElement>(null);
  const [all, setAll] = useState(false);
  const [live, setLive] = useState(false);
  const words = text.split(" ");

  useEffect(() => {
    const el = h.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setAll(true); return; }
    setLive(true);
    const hero = (el.closest("section") as HTMLElement | null) ?? el;
    const ws = Array.from(el.querySelectorAll<HTMLElement>(".tv-word"));
    let raf = 0, px = 0, py = 0, touched = false, sweep = 0, done = false;

    const apply = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const hr = hero.getBoundingClientRect();
      hero.style.setProperty("--mx", `${px - hr.left}px`);
      hero.style.setProperty("--my", `${py - hr.top}px`);
      hero.style.setProperty("--lamp", "1");
      el.style.setProperty("--tx", `${px - r.left}px`);
      el.style.setProperty("--ty", `${py - r.top}px`);
      const near = px > r.left - 30 && px < r.right + 30 && py > r.top - 30 && py < r.bottom + 30;
      el.classList.toggle("touching", near);
      let read = 0;
      for (const w of ws) {
        const b = w.getBoundingClientRect();
        // the lamp is held just above the hand: shadows fall away from it
        const dx = b.left + b.width / 2 - px, dy = b.top + b.height / 2 - (py - 90);
        const m = Math.hypot(dx, dy) || 1;
        w.style.setProperty("--sx", (dx / m).toFixed(3));
        w.style.setProperty("--sy", (dy / m).toFixed(3));
        if (px > b.left - 12 && px < b.right + 12 && py > b.top - 14 && py < b.bottom + 10) w.classList.add("read");
        if (w.classList.contains("read")) read++;
      }
      if (read === ws.length && !done) { done = true; setAll(true); }
    };
    const at = (x: number, y: number) => { px = x; py = y; if (!raf) raf = requestAnimationFrame(apply); };
    const stopSweep = () => { touched = true; if (sweep) cancelAnimationFrame(sweep); sweep = 0; };
    const onMove = (e: PointerEvent) => { stopSweep(); at(e.clientX, e.clientY); };
    const onLeave = () => { el.classList.remove("touching"); };
    hero.addEventListener("pointermove", onMove, { passive: true });
    hero.addEventListener("pointerdown", onMove, { passive: true });
    hero.addEventListener("pointerleave", onLeave, { passive: true });
    hero.addEventListener("pointercancel", onLeave, { passive: true });
    hero.addEventListener("pointerup", (e) => { if (e.pointerType !== "mouse") onLeave(); }, { passive: true });

    // Nobody has touched it yet: one pass of a fingertip along each line, the way Braille is read.
    const start = window.setTimeout(() => {
      if (touched) return;
      const rows: { y: number; x0: number; x1: number }[] = [];
      for (const w of ws) {
        const b = w.getBoundingClientRect();
        const y = b.top + window.scrollY + 10;
        const row = rows.find((q) => Math.abs(q.y - y) < 12);
        if (row) { row.x0 = Math.min(row.x0, b.left); row.x1 = Math.max(row.x1, b.right); } else rows.push({ y, x0: b.left, x1: b.right });
      }
      const speed = Math.max(300, window.innerWidth * 0.42); // px per second
      const spans = rows.map((q) => (q.x1 - q.x0 + 40) / speed * 1000);
      const total = spans.reduce((a, b) => a + b + 140, 0);
      const t0 = performance.now();
      const step = (now: number) => {
        if (touched) return;
        let t = now - t0, i = 0;
        while (i < rows.length && t > spans[i] + 140) { t -= spans[i] + 140; i++; }
        if (i >= rows.length || now - t0 > total) { el.classList.remove("touching"); hero.style.setProperty("--lamp", "0"); sweep = 0; return; }
        const q = rows[i], k = Math.min(1, t / spans[i]);
        px = q.x0 - 20 + (q.x1 - q.x0 + 40) * k; py = q.y - window.scrollY;
        apply();
        sweep = requestAnimationFrame(step);
      };
      sweep = requestAnimationFrame(step);
    }, 1100);

    return () => {
      window.clearTimeout(start); stopSweep(); if (raf) cancelAnimationFrame(raf);
      hero.removeEventListener("pointermove", onMove); hero.removeEventListener("pointerdown", onMove);
      hero.removeEventListener("pointerleave", onLeave); hero.removeEventListener("pointercancel", onLeave);
    };
  }, []);

  const toggle = () => {
    const el = h.current;
    if (all && el) el.querySelectorAll(".tv-word.read").forEach((w) => w.classList.remove("read"));
    setAll(!all);
  };

  return (
    <div className="stack" style={{ ["--gap" as string]: "18px" }}>
      <h1 id={id} ref={h} className={`tv${all ? " all" : ""}`}>
        <span className="sr-only">{text}</span>
        <span className="tv-line" aria-hidden="true">
          {words.map((w, i) => (
            <span className="tv-word" key={i}>
              <span className="tv-br">
                {[...toBraille(w)].map((c, j) => (
                  <span className="tv-cell" key={j}>
                    {cellDots(c).map((on, d) => <span key={d} className={`tv-dot${on ? " on" : ""}`} />)}
                  </span>
                ))}
              </span>
              <span className="tv-print">{w}</span>
            </span>
          ))}
        </span>
        <span className="tv-tip" aria-hidden="true" />
      </h1>
      <noscript><style>{`.tv-print{opacity:1!important;transform:none!important;filter:none!important}`}</style></noscript>
      <div className="tv-help">
        <p>
          {live
            ? "The headline is embossed in uncontracted Braille. Run a finger or the cursor along the dots and the print comes up under it."
            : "The headline is embossed in uncontracted Braille, with its print underneath, the way a twin-vision book is set."}
        </p>
        {live ? <button type="button" className="btn sm" onClick={toggle}>{all ? "Feel it again" : "Show the print"}</button> : null}
      </div>
    </div>
  );
}
