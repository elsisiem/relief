import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getPlate, withBraille } from "@/lib/data";
import { approvedVersion, packable } from "@/lib/pack";
import { STATE_LABEL } from "@/lib/derive";
import { StatusChip } from "@/components/Chips";
import { BrailleText } from "@/components/Braille";
import { PrintButton } from "@/components/PrintButton";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { plate } = await getPlate((await params).id);
  return { title: plate ? `Check sheet: ${plate.title}` : "Not found" };
}

export default async function Sheet({ params }: Props) {
  const { plate } = await getPlate((await params).id);
  if (!plate) notFound();
  const v = approvedVersion(plate);
  const ev = v?.evidence;
  const ok = packable(plate);
  const labels = v ? await withBraille(v) : [];
  const pid = encodeURIComponent(plate.id);
  const approved = (plate as unknown as { approved?: { by?: string; t?: string } }).approved;
  return (
    <div className="wrap sheet-page">
      <div className="spread no-print" style={{ paddingBlock: "22px 14px" }}>
        <Link href={`/plate/${pid}`} className="btn sm"><span aria-hidden="true">←</span> Back to the plate</Link>
        <div className="row">
          {ok ? <a className="btn" href={`/api/pack/${pid}`}>Download classroom pack (ZIP)</a> : null}
          <PrintButton />
        </div>
      </div>
      <article className="sheet paper">
        <header className="stack" style={{ ["--gap" as string]: "6px" }}>
          <p className="note-label">RELIEF check sheet</p>
          <h1 style={{ fontSize: "2rem" }}>{plate.title}</h1>
          <p>
            Tactile plate{v ? `, version ${v.v}` : ""}. {ok ? `Approved by a teacher${approved?.by ? ` (${approved.by})` : ""}${approved?.t ? ` on ${approved.t.slice(0, 10)}` : ""}.` : <strong>Not approved yet ({STATE_LABEL[plate.state] ?? plate.state}). Do not hand this plate to a student.</strong>}
          </p>
        </header>
        <div className="sheet-figs">
          {plate.original_url ? <figure><img src={plate.original_url} alt={`Original figure: ${plate.title}`} /><figcaption>Original</figcaption></figure> : null}
          {v?.preview_url ? <figure><img src={v.preview_url} alt={`Tactile plate version ${v.v}`} /><figcaption>Plate v{v.v}</figcaption></figure> : null}
          {v?.fingertip_url ? <figure><img src={v.fingertip_url} alt="The plate at fingertip resolution" /><figcaption>Fingertip view</figcaption></figure> : null}
        </div>
        {ev ? (
          <>
            <p className="row"><StatusChip status={ev.verdict} large>{ev.verdict} · {ev.checks.filter((c) => c.status === "PASS").length} of {ev.checks.length} checks</StatusChip><span>Measured on the final mesh by a separate inspector and plain code.</span></p>
            <table className="sheet-table">
              <thead><tr><th scope="col">Result</th><th scope="col">Check</th><th scope="col">Measured</th><th scope="col">Rule it is held to</th></tr></thead>
              <tbody>
                {ev.checks.map((c) => (
                  <tr key={c.id}><td><strong>{c.status}</strong></td><th scope="row">{c.name || c.id}</th><td>{c.measured}</td><td>{c.rule}</td></tr>
                ))}
              </tbody>
            </table>
          </>
        ) : <p>This version has not been inspected yet.</p>}
        {labels.length ? (
          <section>
            <h2 style={{ fontSize: "1.2rem", marginBottom: 6 }}>Braille on the plate</h2>
            <ul className="sheet-key">
              {labels.map((l, i) => (
                <li key={i}><BrailleText text={l.onPlate ?? l.text} braille={l.braille} /> <span>{l.onPlate ? `${l.onPlate} (key for “${l.text}”)` : l.text}</span></li>
              ))}
            </ul>
          </section>
        ) : null}
        {plate.description ? <section><h2 style={{ fontSize: "1.2rem", marginBottom: 6 }}>In words</h2><p>{plate.description}</p></section> : null}
        <section>
          <h2 style={{ fontSize: "1.2rem", marginBottom: 6 }}>How to make it</h2>
          <p><strong>Swell paper:</strong> print the PDF in black at 100% scale on swell (capsule) paper, then run it through the fuser. The black areas rise.</p>
          <p><strong>3D printer:</strong> plate flat, raised face up, 0.2 mm layers, no supports. {ev?.checks.find((c) => c.id === "printable")?.measured ? `Estimate from the printability check: ${ev.checks.find((c) => c.id === "printable")!.measured}.` : ""}</p>
        </section>
        <div className="sheet-sign"><span>Checked by touch (name)</span><span>Date</span><span>Student / class</span></div>
      </article>
    </div>
  );
}
