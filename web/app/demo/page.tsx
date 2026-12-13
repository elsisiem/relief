import Link from "next/link";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { getSnapshot } from "@/lib/data";
import { STATE_LABEL, latest } from "@/lib/derive";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Qr } from "@/components/Qr";
import { ResetDemo } from "@/components/ResetDemo";
import { StatusChip } from "@/components/Chips";
import { PlateThumb } from "@/components/PlateThumb";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "You are the teacher" };

export default async function Demo() {
  const snap = await getSnapshot();
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "relief-tawny.vercel.app";
  const url = `https://${host}/demo`;
  const plate = snap.demo[0];
  const v = plate ? latest(plate) : undefined;
  const decided = plate && plate.state !== "awaiting_approval";
  const pid = plate ? encodeURIComponent(plate.id) : "";
  return (
    <div className="wrap">
      <AutoRefresh every={5000} />
      <header className="plate-head">
        <p className="eyebrow">Try the human gate · no sign-in</p>
        <h1>You are the teacher.</h1>
        <p className="lede">
          The factory can draw, build and measure a plate, but it cannot decide that a plate is good enough for a student. A person does. Here is a real
          plate that passed every check: approve it, or send it back with a note, and watch the Board trace record what you did.
        </p>
      </header>
      <section className="compare" aria-label="The demo plate">
        <div className="glass pad stack">
          {plate ? (
            <>
              <div className="sheet" style={{ aspectRatio: "25 / 18" }}><PlateThumb plate={plate} /></div>
              <div className="spread">
                <div className="stack" style={{ ["--gap" as string]: "4px" }}>
                  <h2 style={{ fontSize: "1.4rem" }}>{plate.title}</h2>
                  <div className="row">
                    <span className={`chip ${decided ? (plate.state === "approved" ? "PASS" : "FAIL") : "BLOCKED"}`}>{decided ? `${STATE_LABEL[plate.state] ?? plate.state} by a visitor` : "Waiting for you"}</span>
                    {v?.evidence ? <StatusChip status={v.evidence.verdict}>v{v.v} {v.evidence.verdict}</StatusChip> : null}
                  </div>
                </div>
              </div>
              <div className="row" style={{ ["--gap" as string]: "10px" }}>
                <Link className="btn primary" href={`/plate/${pid}`}>{decided ? "See the decided plate" : "Review and decide"}</Link>
                <Link className="btn" href={`/trace/${pid}`}>Board trace</Link>
                <ResetDemo label={decided ? "Reset so someone else can try" : "Reset"} goTo={false} />
              </div>
              <p className="muted" style={{ fontSize: "0.9rem" }}>
                This is a copy of the real plate <Link href={`/plate/${encodeURIComponent(plate.demo_source ?? "")}`}>{plate.demo_source}</Link>. What you decide is written to the copy only, as actor
                “tvi (visitor)”. Notes become demo rules; the real Board and the real tactile-rules skill are never touched. If you send it back, the demo stops there: the live redraw only runs for real plates.
              </p>
            </>
          ) : (
            <>
              <h2 style={{ fontSize: "1.4rem" }}>Set up the demo plate</h2>
              <p className="muted">This copies a real plate that passed inspection and puts it in front of you for a decision.</p>
              <ResetDemo label="Give me a plate to review" primary />
            </>
          )}
        </div>
        <div className="glass pad stack" style={{ justifyItems: "start" }}>
          <p className="eyebrow">On your phone</p>
          <Qr value={url} label={`QR code for ${url}`} />
          <p className="mono" style={{ overflowWrap: "anywhere" }}>{url}</p>
          <p className="muted" style={{ fontSize: "0.92rem" }}>A teacher reviews plates between classes, so the gate is built for a phone: the Approve and Send back buttons stay docked at the bottom of the screen.</p>
          <hr className="rule" style={{ width: "100%" }} />
          <p className="eyebrow">Demo rules learned from visitors</p>
          {snap.demoRules.length ? (
            <ol style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 6 }}>
              {snap.demoRules.map((r) => <li key={r.n}>{r.text}</li>)}
            </ol>
          ) : <p className="muted" style={{ fontSize: "0.92rem" }}>None yet. Send the plate back with a note and it appears here.</p>}
          <p className="muted" style={{ fontSize: "0.86rem" }}>The rules a real teacher taught the factory are on the <Link href="/rules">Rules</Link> page.</p>
        </div>
      </section>
      <div style={{ height: 56 }} />
    </div>
  );
}
