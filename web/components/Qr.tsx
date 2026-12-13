import qrcode from "qrcode-generator";

/** QR code as inline SVG (server-rendered, no network). */
export function Qr({ value, label, size = 168 }: { value: string; label: string; size?: number }) {
  const qr = qrcode(0, "M");
  qr.addData(value);
  qr.make();
  const n = qr.getModuleCount();
  let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + 2} ${r + 2}h1v1h-1z`;
  return (
    <svg viewBox={`0 0 ${n + 4} ${n + 4}`} width={size} height={size} role="img" aria-label={label} style={{ background: "#fff", borderRadius: 12, boxShadow: "0 0 0 1px rgba(40,30,12,.14)" }} shapeRendering="crispEdges">
      <path d={d} fill="#14120f" />
    </svg>
  );
}
