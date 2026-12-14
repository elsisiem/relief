import { FACTORY_FILES } from "@/lib/factoryFiles";

const CMD = "droid exec -o json --cwd <repo> --append-system-prompt-file <role>.md+tactile-rules/SKILL.md -m claude-opus-5-5 -r <low|medium> [--auto low --remove-tools Execute,Script] \"<task prompt>\"";

/** The Factory files the droids actually run with, readable in place. */
export function FactoryFiles({ only }: { only?: string[] }) {
  const files = only ? FACTORY_FILES.filter((f) => only.includes(f.name)) : FACTORY_FILES;
  return (
    <section className="glass pad stack factory-files" aria-labelledby="ff-title" style={{ ["--gap" as string]: "12px", marginTop: 24 }}>
      <h2 id="ff-title" style={{ fontSize: "1.3rem" }}>Read the droids</h2>
      <p className="muted" style={{ fontSize: "0.92rem" }}>
        Board primitives used: linked tasks with needs, named-profile claims, lease renewals, reopen on FAIL, and an approve task blocked for a person.
      </p>
      <div className="stack" style={{ ["--gap" as string]: "6px" }}>
        <span className="note-label">Exact command line (factory/run.mjs)</span>
        <pre className="ff-pre mono">{CMD}</pre>
        <p className="muted" style={{ fontSize: "0.85rem" }}>Effort: triage and evidence-check low, tracer and rule-compiler medium. The tracer and rule-compiler also get <span className="mono">--auto low --remove-tools Execute,Script</span>.</p>
      </div>
      {files.map((f) => (
        <details key={f.name} className="ff-item">
          <summary><strong>Read the {f.name === "tactile-rules" ? "skill" : "droid"}: {f.name}</strong> <span className="mono muted" style={{ fontSize: "0.82rem" }}>{f.path}</span></summary>
          <pre className="ff-pre mono">{f.text}</pre>
        </details>
      ))}
    </section>
  );
}
