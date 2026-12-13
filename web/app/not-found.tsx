import Link from "next/link";

export default function NotFound() {
  return (
    <div className="wrap section stack" style={{ minHeight: "50vh", alignContent: "center", justifyItems: "start" }}>
      <p className="eyebrow">Not found</p>
      <h1>That plate is not on the floor.</h1>
      <p className="lede">It may still be in triage, or the link is wrong.</p>
      <div className="row"><Link className="btn primary" href="/">Go to the factory floor</Link><Link className="btn" href="/library">Browse the library</Link></div>
    </div>
  );
}
