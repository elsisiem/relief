"use client";
import Link from "next/link";
import { useMemo, useState } from "react";

export interface LibItem {
  id: string; title: string; kind?: string; worksheet?: string; state: string; stateLabel: string;
  verdict?: string | null; checks?: string; labels: string[]; tags: string[]; thumb: React.ReactNode;
}

export function LibraryGrid({ items, publishedCount }: { items: LibItem[]; publishedCount: number }) {
  const [q, setQ] = useState("");
  const [scope, setScope] = useState<"published" | "all">(publishedCount ? "published" : "all");
  const [tag, setTag] = useState<string | null>(null);
  const allTags = useMemo(() => [...new Set(items.flatMap((i) => i.tags))].sort(), [items]);
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return items.filter((it) => (scope === "all" || it.state === "published" || it.state === "approved") &&
      (!tag || it.tags.includes(tag)) &&
      (!needle || [it.title, it.kind, it.worksheet, ...it.labels, ...it.tags].some((s) => s?.toLowerCase().includes(needle))));
  }, [items, q, scope, tag]);
  return (
    <div className="stack" style={{ ["--gap" as string]: "20px" }}>
      <div className="spread">
        <div style={{ flex: "1 1 320px", maxWidth: 520 }}>
          <label className="sr-only" htmlFor="lib-q">Search plates by title, subject or Braille label</label>
          <input id="lib-q" className="search" type="search" placeholder="Search by title, worksheet or label…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="seg" role="group" aria-label="Which plates to show">
          <button type="button" aria-pressed={scope === "published"} onClick={() => setScope("published")}>Published ({publishedCount})</button>
          <button type="button" aria-pressed={scope === "all"} onClick={() => setScope("all")}>All ({items.length})</button>
        </div>
      </div>
      {allTags.length ? (
        <div className="row" role="group" aria-label="Filter by tag" style={{ ["--gap" as string]: "8px" }}>
          {allTags.map((t) => (
            <button key={t} type="button" className="tag" aria-pressed={tag === t} onClick={() => setTag(tag === t ? null : t)}>{t}</button>
          ))}
          <Link className="btn sm" href="/#intake" style={{ marginLeft: "auto" }}>Request a figure</Link>
        </div>
      ) : null}
      <p className="sr-only" role="status">{shown.length} plate{shown.length === 1 ? "" : "s"} shown</p>
      {shown.length ? (
        <ul className="grid" style={{ listStyle: "none", padding: 0, margin: 0 }}>
          {shown.map((it) => (
            <li key={it.id} className="card-wrap">
              <Link className="card glass" href={`/plate/${encodeURIComponent(it.id)}`}>
                <div className="card-art">{it.thumb}</div>
                <div className="card-body">
                  <h2 className="h3">{it.title}</h2>
                  <p className="muted" style={{ fontSize: "0.86rem" }}>{[...it.tags, it.worksheet].filter(Boolean).join(" · ")}</p>
                  <div className="row" style={{ ["--gap" as string]: "6px" }}>
                    <span className={`chip ${it.state === "published" || it.state === "approved" ? "PASS" : it.state === "awaiting_approval" ? "BLOCKED" : ""}`}>{it.stateLabel}</span>
                    {it.checks ? <span className={`chip ${it.verdict ?? ""}`}>{it.checks}</span> : null}
                    {(it.state === "published" || it.state === "approved") && it.verdict === "PASS" ? <span className="chip info" title="Published to the open library under CC BY 4.0; the evidence is on the plate page">CC BY 4.0 · checked</span> : null}
                  </div>
                </div>
              </Link>
              {it.state === "published" || it.state === "approved" ? (
                <a className="btn sm pack-btn" href={`/api/pack/${encodeURIComponent(it.id)}`} aria-label={`Download the classroom pack for ${it.title}`}>
                  <span aria-hidden="true">↓</span> Classroom pack
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <div className="glass empty">{q ? `No plates match “${q}”.` : "Nothing published yet. Approved plates appear here."}</div>
      )}
    </div>
  );
}
