// Generates the sample-plate images in public/fixtures/. Run: node fixtures/gen.mjs
// These are illustrative stand-ins used only until the factory has written real plates to Blob.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { toBraille, cellDots } from "../lib/braille.ts";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "fixtures", "plates");
const W = 250, H = 180;
const INK = "#16130f";

const write = (rel, body) => {
  const p = join(OUT, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, body);
};

const svg = (inner, { bg = "#fbf9f4", defs = "" } = {}) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W * 4}" height="${H * 4}">` +
  `<defs>${DEFS}${defs}</defs><rect width="${W}" height="${H}" fill="${bg}"/>${inner}</svg>`;

const DEFS = `
<pattern id="t-dots" width="3.6" height="3.6" patternUnits="userSpaceOnUse"><circle cx="1.8" cy="1.8" r="0.7" fill="${INK}"/></pattern>
<pattern id="t-lines" width="3.4" height="3.4" patternUnits="userSpaceOnUse" patternTransform="rotate(40)"><rect width="3.4" height="1.1" fill="${INK}"/></pattern>
<pattern id="t-grid" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 .5H4M.5 0V4" stroke="${INK}" stroke-width="1"/></pattern>
<filter id="finger" x="-5%" y="-5%" width="110%" height="110%" color-interpolation-filters="sRGB">
  <feGaussianBlur stdDeviation="2.1"/>
  <feComponentTransfer><feFuncA type="table" tableValues="0 0 0.05 0.5 0.95 1 1 1"/></feComponentTransfer>
</filter>`;

// Braille dots at ADA-ish scale: dot 1.5 mm, pitch 2.5 mm, cell pitch 6.2 mm. (x,y) = top-left of first cell.
function braille(text, x, y, br) {
  const cells = [...(br ?? toBraille(text))];
  let out = "";
  cells.forEach((c, i) => {
    cellDots(c).forEach((on, d) => {
      if (!on) return;
      const cx = x + i * 6.2 + (d >= 3 ? 2.5 : 0);
      const cy = y + (d % 3) * 2.5;
      out += `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="0.75"/>`;
    });
  });
  return `<g fill="${INK}">${out}</g>`;
}
const leader = (x1, y1, x2, y2) =>
  `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${INK}" stroke-width="0.8" stroke-dasharray="2.4 2" fill="none"/>`;
const note = (x, y, t, anchor = "start") =>
  `<text x="${x}" y="${y}" font-family="ui-sans-serif,system-ui,sans-serif" font-size="5.2" font-weight="600" fill="#b3261e" text-anchor="${anchor}">${t}</text>`;
const okNote = (x, y, t) =>
  `<text x="${x}" y="${y}" font-family="ui-sans-serif,system-ui,sans-serif" font-size="5.2" font-weight="600" fill="#1f6f4a">${t}</text>`;

function emit(id, v, raised, labelsSvg, extra = {}) {
  const all = raised + labelsSvg;
  write(`${id}/v${v}/preview.svg`, svg(all));
  write(`${id}/v${v}/fingertip.svg`, svg(`<g filter="url(#finger)">${all}</g>`, { bg: "#f3efe6" }));
  for (const [name, body] of Object.entries(extra)) write(`${id}/v${v}/${name}.svg`, body(all));
}

// ───────────────────────── animal cell (v1 FAIL → v2 PASS) ─────────────────────────
const cellLabels = [
  { text: "nucleus", at: [176, 34], to: [96, 82] },
  { text: "membrane", at: [176, 64], to: [170, 108], end: [172, 70] },
  { text: "mt", at: [176, 94], to: [153, 74] },
  { text: "vacuole", at: [176, 136], to: [136, 124] },
];
const cellLabelsSvg = cellLabels
  .map((l) => braille(l.text, l.at[0], l.at[1]) + leader(l.at[0] - 3, l.at[1] + 2.5, l.to[0], l.to[1]))
  .join("");
const cellRaised = (gapB) => `
<ellipse cx="88" cy="92" rx="76" ry="64" fill="none" stroke="${INK}" stroke-width="1.8"/>
<circle cx="62" cy="92" r="23" fill="url(#t-dots)" stroke="${INK}" stroke-width="1.3"/>
<ellipse cx="128" cy="62" rx="14" ry="6.5" fill="${INK}"/>
<ellipse cx="128" cy="${gapB}" rx="14" ry="6.5" fill="${INK}"/>
<circle cx="118" cy="122" r="13" fill="url(#t-lines)" stroke="${INK}" stroke-width="1.3"/>`;

write(
  "cell-p1f1/original.svg",
  svg(
    `<ellipse cx="88" cy="92" rx="76" ry="64" fill="#fdf1d7" stroke="#c98a2b" stroke-width="1"/>
<circle cx="62" cy="92" r="23" fill="#c9b6e8" stroke="#6b4fa3" stroke-width=".8"/><circle cx="56" cy="88" r="7" fill="#8f6fc9"/>
<ellipse cx="128" cy="62" rx="14" ry="6.5" fill="#f2a65a" stroke="#b5651d" stroke-width=".6"/>
<path d="M117 62q3-5 6 0t6 0 6 0" fill="none" stroke="#b5651d" stroke-width=".6"/>
<ellipse cx="128" cy="76.4" rx="14" ry="6.5" fill="#f2a65a" stroke="#b5651d" stroke-width=".6"/>
<path d="M117 76.4q3-5 6 0t6 0 6 0" fill="none" stroke="#b5651d" stroke-width=".6"/>
<circle cx="118" cy="122" r="13" fill="#bfe3ee" stroke="#4d93a8" stroke-width=".8"/>
<g font-family="Georgia,serif" font-size="6" fill="#222">
<text x="178" y="38">nucleus</text><text x="178" y="68">cell membrane</text><text x="178" y="98">mitochondria</text><text x="178" y="140">vacuole</text></g>
<g stroke="#444" stroke-width=".4"><path d="M176 36L84 86M176 66L162 104M176 96L143 70M176 138L131 124"/></g>
<text x="12" y="14" font-family="Georgia,serif" font-size="6.5" fill="#222">Figure 1. Parts of an animal cell</text>`,
    { bg: "#ffffff" },
  ),
);
emit("cell-p1f1", 1, cellRaised(76.4), cellLabelsSvg, {
  overlay_separation: (all) =>
    svg(
      `<g opacity=".28">${all}</g><ellipse cx="128" cy="62" rx="14" ry="6.5" fill="${INK}"/><ellipse cx="128" cy="76.4" rx="14" ry="6.5" fill="${INK}"/>
<circle cx="128" cy="69.2" r="9" fill="rgba(179,38,30,.14)" stroke="#b3261e" stroke-width="1"/>
<path d="M146 69.2h14" stroke="#b3261e" stroke-width=".8"/>${note(100, 48, "gap 1.4 mm · rule 3.2 mm", "middle")}`,
    ),
  overlay_fingertip: (all) =>
    svg(
      `<g filter="url(#finger)">${all}</g><rect x="108" y="50" width="40" height="38" rx="6" fill="none" stroke="#b3261e" stroke-width="1" stroke-dasharray="3 2"/>
${note(128, 46, "2 shapes read as 1", "middle")}`,
      { bg: "#f3efe6" },
    ),
  overlay_braille: (all) =>
    svg(
      `<g opacity=".3">${all}</g>${cellLabelsSvg}` +
        cellLabels
          .map((l) => `<rect x="${l.at[0] - 2}" y="${l.at[1] - 2}" width="${[...toBraille(l.text)].length * 6.2 + 1.5}" height="9" rx="2" fill="none" stroke="#1f6f4a" stroke-width=".7"/>` + okNote(l.at[0] - 2, l.at[1] + 13, l.text))
          .join(""),
    ),
});
emit("cell-p1f1", 2, cellRaised(84.6), cellLabelsSvg, {
  overlay_separation: (all) =>
    svg(
      `<g opacity=".28">${all}</g><ellipse cx="128" cy="62" rx="14" ry="6.5" fill="${INK}"/><ellipse cx="128" cy="84.6" rx="14" ry="6.5" fill="${INK}"/>
<path d="M128 68.5v9.6" stroke="#1f6f4a" stroke-width="1"/>${okNote(146, 75, "9.6 mm")}`,
    ),
  overlay_fingertip: (all) => svg(`<g filter="url(#finger)">${all}</g>${okNote(100, 46, "5 of 5 shapes distinct")}`, { bg: "#f3efe6" }),
  overlay_braille: (all) =>
    svg(
      `<g opacity=".3">${all}</g>${cellLabelsSvg}` +
        cellLabels
          .map((l) => `<rect x="${l.at[0] - 2}" y="${l.at[1] - 2}" width="${[...toBraille(l.text)].length * 6.2 + 1.5}" height="9" rx="2" fill="none" stroke="#1f6f4a" stroke-width=".7"/>` + okNote(l.at[0] - 2, l.at[1] + 13, l.text))
          .join(""),
    ),
  overlay_fidelity: () =>
    svg(
      `<ellipse cx="88" cy="92" rx="76" ry="64" fill="#fdf1d7" opacity=".7"/><circle cx="62" cy="92" r="23" fill="#c9b6e8" opacity=".7"/>
<ellipse cx="128" cy="62" rx="14" ry="6.5" fill="#f2a65a" opacity=".7"/><ellipse cx="128" cy="76.4" rx="14" ry="6.5" fill="#f2a65a" opacity=".7"/><circle cx="118" cy="122" r="13" fill="#bfe3ee" opacity=".7"/>
<g fill="none" stroke="#0b6bcb" stroke-width=".9"><ellipse cx="88" cy="92" rx="76" ry="64"/><circle cx="62" cy="92" r="23"/><ellipse cx="128" cy="62" rx="14" ry="6.5"/><ellipse cx="128" cy="84.6" rx="14" ry="6.5"/><circle cx="118" cy="122" r="13"/></g>
<text x="150" y="88" font-family="ui-sans-serif,system-ui,sans-serif" font-size="5" fill="#0b6bcb">moved 8.2 mm for separation</text>`,
      { bg: "#ffffff" },
    ),
});

// ───────────────────────── graphs ─────────────────────────
function axes(box, xr, yr, { grid = false } = {}) {
  const [x0, y0, x1, y1] = box; // svg coords, y0 top
  const sx = (x) => x0 + ((x - xr[0]) / (xr[1] - xr[0])) * (x1 - x0);
  const sy = (y) => y1 - ((y - yr[0]) / (yr[1] - yr[0])) * (y1 - y0);
  let ticks = "";
  for (let x = Math.ceil(xr[0]); x <= xr[1]; x++) if (x !== 0) ticks += `M${sx(x)} ${sy(0) - 1.6}v3.2`;
  const stepY = (yr[1] - yr[0]) > 20 ? 10 : (yr[1] - yr[0]) > 12 ? 2 : 1;
  for (let y = Math.ceil(yr[0] / stepY) * stepY; y <= yr[1]; y += stepY) if (y !== 0) ticks += `M${sx(Math.max(0, xr[0])) - 1.6} ${sy(y)}h3.2`;
  const ax = `<path d="M${x0} ${sy(0)}H${x1}M${sx(Math.max(0, xr[0]))} ${y0}V${y1}${ticks}" stroke="${INK}" stroke-width="1" fill="none"/>`;
  return { sx, sy, ax, grid };
}
const pathOf = (pts) => pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join("");

{
  // parabola y = x^2 - 4
  const a = axes([24, 18, 164, 162], [-4, 4], [-5, 12]);
  const pts = [];
  for (let x = -4; x <= 4.001; x += 0.05) pts.push([a.sx(x), a.sy(x * x - 4)]);
  const curve = `<path d="${pathOf(pts)}" fill="none" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>`;
  const marks = [[-2, 0], [2, 0], [0, -4]].map(([x, y]) => `<circle cx="${a.sx(x)}" cy="${a.sy(y)}" r="2.2" fill="${INK}"/>`).join("");
  const eq = "⠽ ⠐⠶ ⠭⠔⠼⠃ ⠐⠤ ⠼⠙";
  const labels =
    braille("", 176, 30, eq) + braille("x", 158, a.sy(0) + 6) + braille("y", a.sx(0) + 5, 20) +
    braille("-2", a.sx(-2) - 8, a.sy(0) + 6) + braille("2", a.sx(2) - 4, a.sy(0) + 6);
  write(
    "parabola-p1f2/original.svg",
    svg(
      `<g stroke="#d7dde6" stroke-width=".3">${Array.from({ length: 9 }, (_, i) => `<path d="M${a.sx(i - 4)} 18V162"/>`).join("")}${Array.from({ length: 18 }, (_, i) => `<path d="M24 ${a.sy(i - 5)}H164"/>`).join("")}</g>
<path d="M24 ${a.sy(0)}H164M${a.sx(0)} 18V162" stroke="#222" stroke-width=".6"/><path d="${pathOf(pts)}" fill="none" stroke="#1f5fbf" stroke-width="1"/>
<g font-family="Georgia,serif" font-size="6" fill="#222"><text x="176" y="36" font-style="italic">y = x² − 4</text><text x="160" y="${a.sy(0) + 8}" font-style="italic">x</text><text x="${a.sx(0) + 4}" y="24" font-style="italic">y</text>
<text x="${a.sx(-2) - 5}" y="${a.sy(0) + 8}" font-size="5">−2</text><text x="${a.sx(2) - 1}" y="${a.sy(0) + 8}" font-size="5">2</text><text x="${a.sx(0) + 3}" y="${a.sy(-4) + 2}" font-size="5">−4</text></g>
<text x="12" y="12" font-family="Georgia,serif" font-size="6.5" fill="#222">Figure 2. Graph the function.</text>`,
      { bg: "#ffffff" },
    ),
  );
  emit("parabola-p1f2", 1, a.ax + curve + marks, labels, {
    overlay_fidelity: () =>
      svg(
        `<path d="M24 ${a.sy(0)}H164M${a.sx(0)} 18V162" stroke="#999" stroke-width=".5"/><path d="${pathOf(pts)}" fill="none" stroke="#1f5fbf" stroke-width="2.4" opacity=".35"/>
<path d="${pathOf(pts)}" fill="none" stroke="#0b6bcb" stroke-width=".7"/>
${[[-2, 0, "x = −2 · Δ0.2 mm"], [2, 0, "x = 2 · Δ0.2 mm"], [0, -4, "vertex (0, −4) · Δ0.3 mm"]].map(([x, y, t]) => `<circle cx="${a.sx(x)}" cy="${a.sy(y)}" r="3.4" fill="none" stroke="#1f6f4a" stroke-width=".8"/>` + okNote(a.sx(x) + 6, a.sy(y) + (y ? 2 : -5), t)).join("")}`,
        { bg: "#ffffff" },
      ),
    overlay_braille: (all) => svg(`<g opacity=".3">${all}</g>${labels}<rect x="174" y="28" width="66" height="9" rx="2" fill="none" stroke="#1f6f4a" stroke-width=".7"/>${okNote(174, 44, "y = x^2 − 4")}`),
    overlay_separation: (all) => svg(`<g opacity=".5">${all}</g>${okNote(176, 70, "closest pair 4.6 mm")}`),
    overlay_fingertip: (all) => svg(`<g filter="url(#finger)">${all}</g>`, { bg: "#f3efe6" }),
  });
}

{
  // bar chart
  const vals = [["J", 42], ["F", 35], ["M", 58], ["A", 71], ["M", 49]];
  const base = 146, left = 34;
  let bars = `<path d="M${left - 6} 20V${base}H176" stroke="${INK}" stroke-width="1.2" fill="none"/>`;
  let orig = `<path d="M${left - 6} 20V${base}H176" stroke="#222" stroke-width=".6" fill="none"/>`;
  let labels = "";
  vals.forEach(([k, v], i) => {
    const x = left + i * 28, h = v * 1.6;
    bars += `<rect x="${x}" y="${base - h}" width="16" height="${h}" fill="url(#t-${i % 2 ? "lines" : "dots"})" stroke="${INK}" stroke-width="1.2"/>`;
    orig += `<rect x="${x}" y="${base - h}" width="16" height="${h}" fill="${i % 2 ? "#7fb2e5" : "#2f6db5"}"/><text x="${x + 8}" y="${base + 8}" text-anchor="middle" font-family="Georgia,serif" font-size="5.5" fill="#222">${["Jan", "Feb", "Mar", "Apr", "May"][i]}</text><text x="${x + 8}" y="${base - h - 2}" text-anchor="middle" font-family="Georgia,serif" font-size="5" fill="#222">${v}</text>`;
    labels += braille(k.toLowerCase(), x + 5, base + 5) + braille(String(v), x - 1, base - h - 11);
  });
  labels += braille("rain mm", 186, 30);
  write("bars-p2f1/original.svg", svg(orig + `<text x="12" y="12" font-family="Georgia,serif" font-size="6.5" fill="#222">Figure 3. Rainfall by month (mm)</text>`, { bg: "#ffffff" }));
  emit("bars-p2f1", 1, bars, labels, {
    overlay_fingertip: (all) => svg(`<g filter="url(#finger)">${all}</g>${okNote(186, 60, "5 of 5 bars distinct")}`, { bg: "#f3efe6" }),
    overlay_fidelity: () => svg(orig.replaceAll("#2f6db5", "#c9d8ea").replaceAll("#7fb2e5", "#dfe9f4") + vals.map(([, v], i) => `<path d="M${left + i * 28 - 2} ${base - v * 1.6}h20" stroke="#0b6bcb" stroke-width=".8"/>`).join(""), { bg: "#ffffff" }),
  });
}

{
  // distance–time line graph (built, waiting for the inspector)
  const a = axes([30, 20, 170, 150], [0, 8], [0, 8]);
  const data = [[0, 0], [2, 3], [4, 3], [6, 7], [8, 7.5]];
  const pts = data.map(([x, y]) => [a.sx(x), a.sy(y)]);
  const line = `<path d="${pathOf(pts)}" fill="none" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>` + pts.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="2.2" fill="${INK}"/>`).join("");
  const labels = braille("time", 150, 158) + braille("km", 12, 14);
  write(
    "trip-p2f2/original.svg",
    svg(`<path d="M30 150H170M30 20V150" stroke="#222" stroke-width=".6"/><path d="${pathOf(pts)}" fill="none" stroke="#c0392b" stroke-width="1"/>${pts.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="1.4" fill="#c0392b"/>`).join("")}
<g font-family="Georgia,serif" font-size="5.5" fill="#222"><text x="150" y="162">time (h)</text><text x="10" y="16">distance (km)</text></g><text x="60" y="12" font-family="Georgia,serif" font-size="6.5" fill="#222">Figure 4. A bicycle trip</text>`, { bg: "#ffffff" }),
  );
  emit("trip-p2f2", 1, a.ax + line, labels);
}

{
  // sine (still with the tracer) and the photograph (described, not embossed): originals only
  const a = axes([24, 30, 226, 150], [0, 6.283], [-1.2, 1.2]);
  const pts = [];
  for (let x = 0; x <= 6.283; x += 0.05) pts.push([a.sx(x), a.sy(Math.sin(x))]);
  write("sine-p2f3/original.svg", svg(`<path d="M24 ${a.sy(0)}H226M24 30V150" stroke="#222" stroke-width=".6"/><path d="${pathOf(pts)}" fill="none" stroke="#1f5fbf" stroke-width="1"/><text x="12" y="16" font-family="Georgia,serif" font-size="6.5" fill="#222">Figure 5. y = sin x, 0 ≤ x ≤ 2π</text>`, { bg: "#ffffff" }));
  write(
    "photo-p1f3/original.svg",
    svg(
      `<defs><linearGradient id="ph" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8fa3b5"/><stop offset="1" stop-color="#4b5a68"/></linearGradient></defs>
<rect x="20" y="22" width="210" height="136" rx="2" fill="url(#ph)"/><circle cx="96" cy="74" r="20" fill="#e7c9a9"/><path d="M60 158q4-52 36-52t40 52z" fill="#f4f1ea"/>
<path d="M150 150h52v-8h-20l-6-46 14-10-8-12-22 16 10 16-4 36h-16z" fill="#20262c"/><circle cx="176" cy="70" r="7" fill="#394450"/>
<text x="20" y="14" font-family="Georgia,serif" font-size="6.5" fill="#222">A student uses a light microscope.</text>`,
      { bg: "#ffffff" },
    ),
  );
}
console.log("fixtures written to", OUT);
