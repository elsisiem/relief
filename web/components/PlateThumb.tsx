import type { Plate } from "@/lib/types";
import { latest } from "@/lib/derive";
import { ReliefArt } from "./ReliefArt";

/** Sample plates are black-on-white drawings we light ourselves; real previews arrive already shaded by the engine. */
export const needsEmboss = (url?: string) => Boolean(url && /\.svg(\?|$)/.test(url));

export function PlateThumb({ plate, preferOriginal = false }: { plate: Plate; preferOriginal?: boolean }) {
  const v = latest(plate);
  const src = (!preferOriginal && v?.preview_url) || plate.original_url || v?.preview_url;
  if (!src) return <div className="fill" style={{ background: "var(--paper-2)" }} aria-hidden="true" />;
  const isPlate = src === v?.preview_url;
  const alt = isPlate ? `Tactile plate: ${plate.title}` : `Original figure: ${plate.title}`;
  if (isPlate && needsEmboss(src)) return <ReliefArt src={src} alt={alt} mm={plate.plate_mm} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} loading="lazy" />;
}
