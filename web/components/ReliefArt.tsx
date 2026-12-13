/** A plate image lit from the top-left so the black ink reads as raised relief (SVG lighting filter). */
export function ReliefArt({ src, alt, mm = [250, 180], flat = false }: { src: string; alt: string; mm?: [number, number]; flat?: boolean }) {
  return (
    <svg viewBox={`0 0 ${mm[0]} ${mm[1]}`} role="img" aria-label={alt} preserveAspectRatio="xMidYMid slice">
      <rect width={mm[0]} height={mm[1]} fill="#efe9dc" />
      <image href={src} width={mm[0]} height={mm[1]} preserveAspectRatio="xMidYMid meet" filter={flat ? undefined : "url(#relief-emboss)"} />
    </svg>
  );
}
