import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible_Next, Atkinson_Hyperlegible_Mono } from "next/font/google";
import "./globals.css";
import { Nav } from "@/components/Nav";
import { Braille } from "@/components/Braille";

// Atkinson Hyperlegible was drawn by the Braille Institute for low-vision readers; it sets every word on this site.
const ui = Atkinson_Hyperlegible_Next({ subsets: ["latin"], variable: "--f-ui", display: "swap" });
const mono = Atkinson_Hyperlegible_Mono({ subsets: ["latin"], variable: "--f-mono", display: "swap" });

export const metadata: Metadata = {
  title: { default: "RELIEF · tactile graphics, checked before they are touched", template: "%s · RELIEF" },
  description:
    "A tactile-graphics factory for blind students. Drop a worksheet; agents turn each figure into a swell-paper page and a 3D-printable plate with Braille, independent checks prove it, and the teacher approves.",
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f3eee4" },
    { media: "(prefers-color-scheme: dark)", color: "#14120f" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${ui.variable} ${mono.variable}`}>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <div className="backdrop" aria-hidden="true" />
        {/* One raking light, top-left: turns a black-on-white plate image into raised relief. */}
        <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true" focusable="false">
          <defs>
            <filter id="relief-emboss" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
              <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -0.4 -0.4 -0.4 0 1.12" result="h" />
              <feGaussianBlur in="h" stdDeviation="0.45" result="hb" />
              <feDiffuseLighting in="hb" surfaceScale="2.4" diffuseConstant="1.86" lightingColor="#f7f0e1" result="lit">
                <feDistantLight azimuth="225" elevation="32" />
              </feDiffuseLighting>
              <feColorMatrix in="SourceGraphic" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 0.05 0" result="tint" />
              <feBlend in="tint" in2="lit" mode="multiply" />
            </filter>
          </defs>
        </svg>
        <header className="nav">
          <div className="wrap">
            <Nav brand={<Braille text="relief" size={4} decorative />} />
          </div>
        </header>
        <main id="main" tabIndex={-1}>{children}</main>
        <footer className="foot">
          <div className="wrap">
            <hr className="rule" />
            <nav className="row" aria-label="Footer" style={{ paddingTop: 22, ["--gap" as string]: "18px" }}>
              <a href="/">Factory</a><a href="/library">Library</a><a href="/rules">Learned rules</a><a href="/demo">Try the human gate</a><a href="/districts">For districts</a>
            </nav>
            <div className="foot-in" style={{ paddingTop: 12 }}>
              <p>
                RELIEF. The droid drew it, a different droid and plain code measured it, a person decides.
              </p>
              <p>
                Checks cite ADA 703.3 (Braille dot geometry), UEB Grade 1 Braille, and the BANA/APH 3.2 mm separation guideline.
              </p>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
