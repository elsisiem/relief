#!/usr/bin/env node
// Local end-to-end loop for one figure (no Board, no Blob) - proves the factory line and records real timings.
//   node factory/loop.mjs <figure.png> <outdir> [--question "..."] [--max-reopens 2] [--review 1]
// triage droid -> (MAKE) tracer droid -> engine build -> engine inspect -> FAIL? reopen tracer with feedback (max 2)
//   -> optional evidence-check droid on the final version. Writes outdir/loop.json with per-step timings + droid usage.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runTriage, runTracer, runEvidenceCheck } from './run.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENGINE = path.join(REPO, 'engine');
const PY = process.env.RELIEF_PYTHON || 'python3';

function engine(mod, args) {
  const t0 = Date.now();
  const r = spawnSync(PY, ['-m', mod, ...args], { cwd: ENGINE, encoding: 'utf8', timeout: 5 * 60 * 1000 });
  return { ok: r.status === 0, ms: Date.now() - t0, out: (r.stdout || '').slice(-600), err: (r.stderr || '').slice(-1200) };
}

export async function loop(figure, outdir, { question, maxReopens = 2, review = true } = {}) {
  outdir = path.resolve(outdir); fs.mkdirSync(outdir, { recursive: true });
  const T0 = Date.now(), steps = [];
  const step = (s) => { steps.push(s); console.error('[loop]', JSON.stringify(s).slice(0, 300)); };

  const tri = await runTriage(figure, outdir, { question });
  step({ step: 'triage', ms: tri.wall_ms, decision: tri.result?.decision, kind: tri.result?.kind, credits: tri.usage.factory_credits, session: tri.session_id });
  if (tri.result?.decision !== 'MAKE') return finish('described_or_ask');

  let feedback = null, verdict = null;
  for (let v = 1; v <= 1 + maxReopens; v++) {
    const vdir = path.join(outdir, `v${v}`);
    const tr = await runTracer(figure, outdir, { question, feedback, version: v });
    fs.mkdirSync(vdir, { recursive: true });
    if (fs.existsSync(path.join(outdir, 'figure.py'))) fs.copyFileSync(path.join(outdir, 'figure.py'), path.join(vdir, 'figure.py'));
    fs.copyFileSync(path.join(outdir, 'droid.json'), path.join(vdir, 'droid_tracer.json'));
    step({ step: 'trace', v, ms: tr.wall_ms, ok: tr.ok, error: tr.error, model: tr.model, credits: tr.usage.factory_credits, session: tr.session_id, reply: tr.reply });
    if (!tr.ok) return finish('trace_failed');
    const b = engine('relief.build', [path.join(vdir, 'figure.py'), vdir]);
    step({ step: 'build', v, ms: b.ms, ok: b.ok, out: b.out.trim(), err: b.ok ? undefined : b.err });
    const orig = path.join(outdir, 'original' + path.extname(figure));
    const ins = engine('relief.inspect', [vdir, '--original', orig]);
    let ev = null; try { ev = JSON.parse(fs.readFileSync(path.join(vdir, 'evidence.json'), 'utf8')); } catch {}
    verdict = ev?.verdict || (b.ok ? 'BLOCKED' : 'FAIL');
    step({ step: 'inspect', v, ms: ins.ms, verdict, failing: (ev?.checks || []).filter((c) => c.status !== 'PASS').map((c) => `${c.id}: ${c.measured}`),
      err: ins.ok ? undefined : ins.err });
    if (verdict === 'PASS') break;
    if (verdict === 'BLOCKED' && ev) break; // BLOCKED goes straight to the teacher; only FAIL reopens the trace
    if (!ev) { // build crashed: hand the traceback to the tracer as feedback
      ev = { verdict: 'FAIL', summary: 'build failed', feedback_for_tracer: `relief.build failed: ${b.err.split('\n').slice(-6).join(' | ')}`, checks: [] };
      fs.writeFileSync(path.join(vdir, 'evidence.json'), JSON.stringify(ev, null, 2));
    }
    feedback = path.join(vdir, 'evidence.json');
  }
  if (review) {
    const last = fs.readdirSync(outdir).filter((d) => /^v\d+$/.test(d)).sort((a, b) => +a.slice(1) - +b.slice(1)).at(-1);
    const rv = await runEvidenceCheck(path.join(outdir, last), { original: path.join(outdir, 'original' + path.extname(figure)), question });
    step({ step: 'evidence-check', v: last, ms: rv.wall_ms, verdict: rv.result?.verdict, next_action: rv.result?.next_action, credits: rv.usage.factory_credits, session: rv.session_id });
  }
  return finish(verdict === 'PASS' ? 'awaiting_approval' : verdict === 'BLOCKED' ? 'blocked_to_tvi' : 'failed_max_reopens_blocked_to_tvi');

  function finish(state) {
    const credits = steps.reduce((a, s) => a + (s.credits || 0), 0);
    const rec = { figure, state, total_ms: Date.now() - T0, factory_credits: credits, steps, finished: new Date().toISOString() };
    fs.writeFileSync(path.join(outdir, 'loop.json'), JSON.stringify(rec, null, 2));
    return rec;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), pos = [], f = {};
  for (let i = 0; i < a.length; i++) a[i].startsWith('--') ? (f[a[i].slice(2)] = a[++i]) : pos.push(a[i]);
  if (pos.length < 2) { console.error('usage: loop.mjs <figure.png> <outdir> [--question q] [--max-reopens 2] [--review 1|0]'); process.exit(2); }
  const rec = await loop(pos[0], pos[1], { question: f.question, maxReopens: f['max-reopens'] ? +f['max-reopens'] : 2, review: f.review !== '0' });
  console.log(JSON.stringify({ state: rec.state, total_ms: rec.total_ms, factory_credits: rec.factory_credits,
    steps: rec.steps.map((s) => `${s.step}${s.v ? ' v' + s.v : ''}: ${s.verdict || s.decision || (s.ok === false ? 'FAIL' : 'ok')} ${Math.round(s.ms / 1000)}s`) }, null, 2));
}
