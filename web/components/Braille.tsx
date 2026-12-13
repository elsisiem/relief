import { cellDots, toBraille } from "@/lib/braille";

/** Braille drawn as real raised dots. Screen readers get the print text; the Unicode cells ride along in data-braille. */
export function Braille({
  text, braille, size = 5, ink = false, decorative = false,
}: { text: string; braille?: string; size?: number; ink?: boolean; decorative?: boolean }) {
  const cells = [...(braille && braille.length ? braille : toBraille(text))];
  const a11y = decorative ? ({ "aria-hidden": true } as const) : ({ role: "img", "aria-label": `Braille: ${text}` } as const);
  return (
    <span className={`br${ink ? " ink" : ""}`} style={{ ["--d" as string]: `${size}px` }} data-braille={cells.join("")} {...a11y}>
      {cells.map((c, i) => (
        <span className="br-cell" key={i} aria-hidden="true">
          {cellDots(c === " " ? "⠀" : c).map((on, d) => (
            <span key={d} className={`br-dot${on ? " on" : ""}`} />
          ))}
        </span>
      ))}
    </span>
  );
}

/** The same cells as Unicode Braille text, for copy/paste and Braille displays. */
export function BrailleText({ text, braille }: { text: string; braille?: string }) {
  return (
    <span lang="en-Brai" aria-label={`${text}, in Braille`} style={{ fontSize: "1.25em", letterSpacing: "0.04em" }}>
      {braille && braille.length ? braille : toBraille(text)}
    </span>
  );
}
