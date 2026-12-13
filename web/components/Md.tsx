import { Fragment } from "react";

/** Small, safe renderer for the Markdown the agents post to Board threads (bold, code, links, lists, tables, diffs). */
function inline(s: string, k: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|https?:\/\/[^\s)|]+)/g;
  let last = 0, m: RegExpExecArray | null, i = 0;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index));
    const t = m[0];
    if (t.startsWith("**")) out.push(<strong key={`${k}b${i}`}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith("`")) out.push(<code key={`${k}c${i}`} className="mono">{t.slice(1, -1)}</code>);
    else {
      const url = t.replace(/[.,;:]+$/, "");
      const name = url.split("?")[0].split("/").slice(-2).join("/");
      out.push(<a key={`${k}a${i}`} href={url} target="_blank" rel="noreferrer" className="mono">{name}</a>);
      if (url.length < t.length) out.push(t.slice(url.length));
    }
    last = m.index + t.length;
    i++;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}

export function Md({ text }: { text: string }) {
  const lines = text.replace(/\r/g, "").split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim().startsWith("```")) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) body.push(lines[i++]);
      i++;
      blocks.push(
        <div className="diff" key={blocks.length} role="region" aria-label="Code" tabIndex={0}>
          {body.map((b, j) => {
            const op = /^[+-](?![+-])/.test(b) ? b[0] : " ";
            return <div key={j} className={op === "+" ? "add" : op === "-" ? "del" : undefined}><span aria-hidden="true">{op === " " ? "" : op}</span><span>{(op === " " ? b : b.slice(1)) || " "}</span></div>;
          })}
        </div>,
      );
      continue;
    }
    if (line.trim().startsWith("|")) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        const cells = lines[i].trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
        if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) rows.push(cells);
        i++;
      }
      const [head, ...body] = rows;
      blocks.push(
        <div key={blocks.length} style={{ overflowX: "auto" }}>
          <table className="md-table">
            <thead><tr>{head?.map((c, j) => <th key={j} scope="col">{c}</th>)}</tr></thead>
            <tbody>{body.map((r, j) => <tr key={j}>{r.map((c, l) => <td key={l} className={/^(PASS|FAIL|BLOCKED)$/.test(c) ? `v-${c}` : undefined}>{inline(c, `t${j}${l}`)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      );
      continue;
    }
    if (/^\s*[-*] /.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*] /.test(lines[i])) items.push(lines[i++].replace(/^\s*[-*] /, ""));
      blocks.push(<ul key={blocks.length} className="md-list">{items.map((it, j) => <li key={j}>{inline(it, `l${j}`)}</li>)}</ul>);
      continue;
    }
    if (!line.trim()) { i++; continue; }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !lines[i].trim().startsWith("|") && !lines[i].trim().startsWith("```") && !/^\s*[-*] /.test(lines[i])) para.push(lines[i++]);
    blocks.push(<p key={blocks.length} style={{ overflowWrap: "anywhere" }}>{para.map((p, j) => <Fragment key={j}>{j ? <br /> : null}{inline(p, `p${j}`)}</Fragment>)}</p>);
  }
  return <div className="md">{blocks}</div>;
}
