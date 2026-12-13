#!/usr/bin/env node
// RELIEF factory runner: wraps `droid exec` for the three custom droids in .factory/droids.
//
//   node factory/run.mjs tracer   <figure.png> <outdir> [--feedback evidence.json] [--prev figure.py] [--question "..."] [--v N]
//   node factory/run.mjs triage   <figure.png> <outdir> [--question "..."]
//   node factory/run.mjs evidence <plate_outdir> --original <original.png> [--question "..."]
//   node factory/run.mjs rule-compiler <sent_plate_outdir> <workdir> --id L<n> --note "..." [--library dir1,dir2,...]
//
// Outputs: tracer -> outdir/figure.py ; triage -> outdir/triage.json ; evidence -> outdir/review.json
// Every run logs droid session id, model, credits, tokens, timings to outdir/droid_<role>.json
// (tracer also to outdir/droid.json). Exit code 0 on success, 1 on failure (details in the json).
// Importable: import { runTracer, runTriage, runEvidenceCheck } from './factory/run.mjs'
//
// Env: RELIEF_MODEL (default claude-opus-5-5, falls back to droid's default), RELIEF_EFFORT_<ROLE>,
//      DROID_BIN, RELIEF_ENV_FILE (where FACTORY_API_KEY lives if the droid login fails; never printed).

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const DROIDS = path.join(REPO, '.factory', 'droids');
const SKILL = path.join(REPO, '.factory', 'skills', 'tactile-rules', 'SKILL.md');
const DROID_BIN = process.env.DROID_BIN || (fs.existsSync(path.join(os.homedir(), '.local/bin/droid'))
  ? path.join(os.homedir(), '.local/bin/droid') : 'droid');
const ENV_FILE = process.env.RELIEF_ENV_FILE || path.join(os.homedir(), 'sleigh', '.env');
const MODELS = [...new Set([process.env.RELIEF_MODEL, 'claude-opus-5-5', ''].filter((m) => m !== undefined))];
const EFFORT = { tracer: 'medium', triage: 'low', evidence: 'low', 'rule-compiler': 'medium' };
const TRACER_NO_TOOLS = 'Execute,Script'; // the tracer only reads images/docs and writes figure.py; checks belong to the inspector
const TIMEOUT_MS = Number(process.env.RELIEF_DROID_TIMEOUT_MS || 8 * 60 * 1000);

const log = (...a) => console.error('[relief-factory]', ...a);

function stripFrontmatter(md) {
  return md.replace(/^---\n[\s\S]*?\n---\n/, '');
}

// System prompt = custom droid body + the tactile-rules skill (always loaded, incl. learned rules).
function systemPromptFile(role) {
  const droidMd = fs.readFileSync(path.join(DROIDS, `${role === 'evidence' ? 'evidence-check' : role}.md`), 'utf8');
  const skill = fs.existsSync(SKILL) ? stripFrontmatter(fs.readFileSync(SKILL, 'utf8')) : '';
  const f = path.join(os.tmpdir(), `relief-${role}-${process.pid}-${Date.now()}.md`);
  fs.writeFileSync(f, `${stripFrontmatter(droidMd)}\n\n# Loaded skill: tactile-rules\n${skill}\n`);
  return f;
}

function readEnvKey() {
  try {
    const m = fs.readFileSync(ENV_FILE, 'utf8').match(/^\s*(?:export\s+)?FACTORY_API_KEY\s*=\s*["']?([^"'\s]+)/m);
    return m ? m[1] : null;
  } catch { return null; }
}

function execDroid({ prompt, sysFile, model, effort, auto, cwd, sessionId, env, removeTools }) {
  const args = ['exec', '-o', 'json', '--cwd', cwd, '--append-system-prompt-file', sysFile];
  if (model) args.push('-m', model);
  if (effort) args.push('-r', effort);
  if (auto) args.push('--auto', auto);
  if (removeTools) args.push('--remove-tools', removeTools);
  if (sessionId) args.push('-s', sessionId);
  args.push(prompt);
  return new Promise((resolve) => {
    const t0 = Date.now();
    const ch = spawn(DROID_BIN, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    ch.stdout.on('data', (d) => (out += d));
    ch.stderr.on('data', (d) => (err += d));
    const timer = setTimeout(() => ch.kill('SIGTERM'), TIMEOUT_MS);
    ch.on('close', (code) => {
      clearTimeout(timer);
      let result = null;
      for (const line of out.trim().split('\n').reverse()) {
        try { const j = JSON.parse(line); if (j && j.type === 'result') { result = j; break; } } catch {}
      }
      if (!result) { try { result = JSON.parse(out); } catch {} }
      resolve({ code, result, stderr: err.slice(-2000), stdoutTail: out.slice(-1500), wall_ms: Date.now() - t0 });
    });
  });
}

const looksAuth = (r) => /auth|api key|login|unauthori[sz]ed|401|403/i.test(`${r.stderr} ${r.stdoutTail}`);
const looksModel = (r) => /model/i.test(`${r.stderr} ${r.stdoutTail}`) && !r.result;

// Runs one droid call with model fallback and one auth retry. Returns {r, model, attempts}.
async function callDroid(opts) {
  const attempts = [];
  let env = { ...process.env };
  for (const model of MODELS) {
    let r = await execDroid({ ...opts, model, env });
    attempts.push(summ(r, model));
    if ((!r.result || r.result.is_error) && looksAuth(r) && !env.FACTORY_API_KEY) {
      const key = readEnvKey();
      if (key) {
        log('droid auth failed; retrying with FACTORY_API_KEY from env file');
        env = { ...env, FACTORY_API_KEY: key };
        r = await execDroid({ ...opts, model, env });
        attempts.push(summ(r, model, 'api-key'));
      }
    }
    if (r.result && !r.result.is_error) return { r, model: model || 'default', attempts, env };
    if (!looksModel(r) && r.result) return { r, model: model || 'default', attempts, env };
    log(`model ${model || 'default'} failed (code ${r.code}); trying next`);
  }
  return { r: null, model: null, attempts, env };
}

function summ(r, model, note) {
  return { model: model || 'default', note, code: r.code, wall_ms: r.wall_ms, ok: !!(r.result && !r.result.is_error),
    session_id: r.result?.session_id, error: r.result ? (r.result.is_error ? String(r.result.result).slice(0, 300) : undefined)
      : (r.stderr || r.stdoutTail).slice(-300) };
}

function usageOf(results) {
  const u = { factory_credits: 0, input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0,
    cache_creation_input_tokens: 0, thinking_tokens: 0, duration_ms: 0, num_turns: 0, by_model: {} };
  for (const res of results) {
    if (!res) continue;
    for (const k of ['factory_credits', 'input_tokens', 'output_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens', 'thinking_tokens'])
      u[k] += (res.usage?.[k] || 0) + (res.child_usage?.[k] || 0);
    u.duration_ms += res.duration_ms || 0;
    u.num_turns += res.num_turns || 0;
    for (const [m, v] of Object.entries(res.usage?.by_model || {})) u.by_model[m] = (u.by_model[m] || 0) + (v.model_calls || 1);
  }
  return u;
}

function writeLog(outdir, role, rec) {
  fs.mkdirSync(outdir, { recursive: true });
  const body = JSON.stringify(rec, null, 2);
  fs.writeFileSync(path.join(outdir, `droid_${role}.json`), body);
  if (role === 'tracer') fs.writeFileSync(path.join(outdir, 'droid.json'), body);
}

function stripFences(t) {
  const m = String(t || '').match(/```(?:python|py|json)?\s*\n([\s\S]*?)```/);
  return m ? m[1] : String(t || '');
}

function parseJsonLoose(t) {
  const s = stripFences(t);
  try { return JSON.parse(s); } catch {}
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(s.slice(a, b + 1)); } catch {} }
  return null;
}

function validateFigure(file) {
  if (!fs.existsSync(file)) return 'figure.py was not written';
  const src = fs.readFileSync(file, 'utf8');
  if (!/^\s*(from\s+relief\s+import|import\s+relief)/m.test(src)) return 'figure.py does not import relief';
  if (!/^def\s+build\s*\(/m.test(src)) return 'figure.py does not define build(p)';
  const bad = src.match(/^\s*(?:import|from)\s+(?!math\b|relief\b)(\w+)/m);
  if (bad) return `figure.py imports a forbidden module: ${bad[1]} (only math and relief allowed)`;
  const pc = spawnSync('python3', ['-c', 'import ast,sys; ast.parse(open(sys.argv[1]).read())', file], { encoding: 'utf8' });
  if (pc.status !== 0) return `figure.py has a syntax error: ${(pc.stderr || '').trim().split('\n').slice(-3).join(' ')}`;
  return null;
}

function rel(p) { return path.resolve(p); }

function stage(outdir, src, name) {
  // copy inputs next to the outputs so the droid reads them from one place
  const dst = path.join(outdir, name);
  if (path.resolve(src) !== path.resolve(dst)) fs.copyFileSync(src, dst);
  return dst;
}

// ---------------------------------------------------------------- tracer
export async function runTracer(figure, outdir, { feedback, prev, question, version, overlays } = {}) {
  outdir = rel(outdir); fs.mkdirSync(outdir, { recursive: true });
  const t0 = Date.now();
  const orig = stage(outdir, figure, 'original' + (path.extname(figure) || '.png'));
  const out = path.join(outdir, 'figure.py');
  const readme = path.join(REPO, 'engine', 'README.md');
  let prompt = `Trace this worksheet figure into a tactile plate.\n` +
    `- Figure image: ${orig} (open it with Read and look at it).\n` +
    (question ? `- Worksheet question for this figure: ${JSON.stringify(question)}\n` : '') +
    (fs.existsSync(readme) ? `- DSL reference (authoritative): ${readme}\n` : '') +
    `- Write the plate program to exactly: ${out}\n`;
  if (feedback) {
    const fb = stage(outdir, feedback, 'evidence_prev.json');
    let ev = {}; try { ev = JSON.parse(fs.readFileSync(fb, 'utf8')); } catch {}
    const prevPy = prev || (fs.existsSync(out) ? out : null);
    let prevCopy = null;
    if (prevPy) { prevCopy = path.join(outdir, 'figure_prev.py'); if (path.resolve(prevPy) !== prevCopy) fs.copyFileSync(prevPy, prevCopy); }
    fs.rmSync(out, { force: true }); // the droid must write a fresh file; a stale one never passes as output
    const ovs = (overlays || []).concat((ev.checks || []).filter((c) => c.status !== 'PASS' && c.image)
      .map((c) => path.join(path.dirname(feedback), c.image))).filter((p) => fs.existsSync(p));
    prompt += `\nThis is a REOPEN (version ${version || 2}). The independent inspector rejected the previous plate.\n` +
      `- Inspector evidence: ${fb}\n- feedback_for_tracer: ${JSON.stringify(ev.feedback_for_tracer || ev.summary || '')}\n` +
      `- Failing checks: ${JSON.stringify((ev.checks || []).filter((c) => c.status !== 'PASS').map((c) => ({ id: c.id, measured: c.measured, rule: c.rule })))}\n` +
      (ovs.length ? `- Failing overlay images (open them): ${ovs.join(', ')}\n` : '') +
      (prevCopy ? `- Previous figure.py: ${prevCopy}\n` : '') +
      `Fix the specific failing problem with the smallest change; keep what passed. Start from the previous figure.py and write the full fixed program to ${out} (a new file; the old one was moved to figure_prev.py). You cannot run the build; the inspector will re-measure.\n`;
  }
  const sysFile = systemPromptFile('tracer');
  const results = [];
  let attempts = [], model = null, error = null, sessionId = null;
  try {
    let c = await callDroid({ prompt, sysFile, effort: process.env.RELIEF_EFFORT_TRACER || EFFORT.tracer, auto: 'low', cwd: REPO, removeTools: TRACER_NO_TOOLS });
    attempts = c.attempts; model = c.model;
    if (c.r?.result) { results.push(c.r.result); sessionId = c.r.result.session_id; }
    // fallback: droid answered with code instead of writing the file
    if (!fs.existsSync(out) && c.r?.result?.result && /def\s+build/.test(c.r.result.result)) fs.writeFileSync(out, stripFences(c.r.result.result));
    if (fs.existsSync(out)) fs.writeFileSync(out, stripFences(fs.readFileSync(out, 'utf8')));
    error = c.r ? validateFigure(out) : 'droid exec failed for every model';
    if (error && c.r && sessionId) { // retry once in the same session with the concrete error
      log('figure.py invalid, retrying once:', error);
      const r2 = await execDroid({ prompt: `Validation failed: ${error}. Rewrite ${out} so it imports relief, defines build(p), uses only math+relief, and parses. Write only that file.`,
        sysFile, model: c.model === 'default' ? '' : c.model, effort: process.env.RELIEF_EFFORT_TRACER || EFFORT.tracer, auto: 'low', cwd: REPO, sessionId, env: c.env, removeTools: TRACER_NO_TOOLS });
      attempts.push(summ(r2, c.model, 'validation-retry'));
      if (r2.result) results.push(r2.result);
      if (!fs.existsSync(out) && r2.result?.result && /def\s+build/.test(r2.result.result)) fs.writeFileSync(out, stripFences(r2.result.result));
      if (fs.existsSync(out)) fs.writeFileSync(out, stripFences(fs.readFileSync(out, 'utf8')));
      error = validateFigure(out);
    }
  } finally { fs.rmSync(sysFile, { force: true }); }
  const rec = { role: 'tracer', droid: '.factory/droids/tracer.md', skill: '.factory/skills/tactile-rules', ok: !error, error,
    model, session_id: sessionId, sessions: results.map((r) => r.session_id), version: version || (feedback ? 2 : 1),
    reopen: !!feedback, figure: figure, output: out, reply: results.at(-1)?.result?.slice(0, 500),
    usage: usageOf(results), wall_ms: Date.now() - t0, attempts, finished: new Date().toISOString() };
  writeLog(outdir, 'tracer', rec);
  return rec;
}

// ---------------------------------------------------------------- triage
export async function runTriage(figure, outdir, { question } = {}) {
  outdir = rel(outdir); fs.mkdirSync(outdir, { recursive: true });
  const t0 = Date.now();
  const orig = stage(outdir, figure, 'original' + (path.extname(figure) || '.png'));
  const prompt = `Triage this worksheet figure. Image: ${orig} (open it with Read).` +
    (question ? ` Worksheet question: ${JSON.stringify(question)}.` : '') + ` Reply with the strict JSON only.`;
  return jsonRole('triage', prompt, outdir, 'triage.json', t0, figure, (j) => ['MAKE', 'DESCRIBE', 'ASK'].includes(j?.decision));
}

// ---------------------------------------------------------------- evidence-check
export async function runEvidenceCheck(plateDir, { original, question } = {}) {
  plateDir = rel(plateDir);
  const t0 = Date.now();
  const files = ['evidence.json', 'preview.png', 'fingertip.png', 'braille.json', 'figure.py']
    .map((f) => path.join(plateDir, f)).filter((f) => fs.existsSync(f));
  const overlays = fs.readdirSync(plateDir).filter((f) => /^overlay_.*\.png$/.test(f)).map((f) => path.join(plateDir, f));
  let orig = original ? stage(plateDir, original, 'original_for_review' + path.extname(original)) : null;
  if (!orig) for (const n of ['original.png', 'original.jpg']) if (fs.existsSync(path.join(plateDir, n))) orig = path.join(plateDir, n);
  const prompt = `Review this tactile plate independently.\n- Original figure: ${orig || 'MISSING'}\n` +
    (question ? `- Worksheet question: ${JSON.stringify(question)}\n` : '') +
    `- Plate files: ${files.join(', ')}\n- Overlays: ${overlays.join(', ') || 'none'}\nOpen every image you cite. Reply with the strict JSON only.`;
  return jsonRole('evidence', prompt, plateDir, 'review.json', t0, plateDir,
    (j) => ['PASS', 'FAIL', 'BLOCKED'].includes(j?.verdict) && Array.isArray(j?.checks));
}

async function jsonRole(role, prompt, outdir, outName, t0, input, ok) {
  const sysFile = systemPromptFile(role);
  const results = []; let attempts = [], model = null, parsed = null, error = null, sessionId = null;
  try {
    const c = await callDroid({ prompt, sysFile, effort: process.env[`RELIEF_EFFORT_${role.toUpperCase()}`] || EFFORT[role], cwd: REPO });
    attempts = c.attempts; model = c.model;
    if (c.r?.result) { results.push(c.r.result); sessionId = c.r.result.session_id; parsed = parseJsonLoose(c.r.result.result); }
    if (!ok(parsed) && sessionId) {
      const r2 = await execDroid({ prompt: 'Your reply was not the required strict JSON. Reply again with ONLY the JSON object.',
        sysFile, model: c.model === 'default' ? '' : c.model, effort: EFFORT[role], cwd: REPO, sessionId, env: c.env });
      attempts.push(summ(r2, c.model, 'json-retry'));
      if (r2.result) { results.push(r2.result); parsed = parseJsonLoose(r2.result.result); }
    }
    error = ok(parsed) ? null : (c.r ? 'droid reply was not valid JSON' : 'droid exec failed for every model');
  } finally { fs.rmSync(sysFile, { force: true }); }
  if (parsed) fs.writeFileSync(path.join(outdir, outName), JSON.stringify(parsed, null, 2));
  const rec = { role, droid: `.factory/droids/${role === 'evidence' ? 'evidence-check' : role}.md`, ok: !error, error, model,
    session_id: sessionId, sessions: results.map((r) => r.session_id), input, output: path.join(outdir, outName),
    usage: usageOf(results), wall_ms: Date.now() - t0, attempts, finished: new Date().toISOString() };
  writeLog(outdir, role, rec);
  return { ...rec, result: parsed };
}

// ---------------------------------------------------------------- rule-compiler
// Teacher note -> engine/rules/<id>.py (def check(plate) -> (status, measured, detail)) + a corrected figure.py.
// Validation: the check must FAIL on the sent-back plate and PASS (applicable) on a plate that obeys the note
// (the corrected figure built locally, or any library plate). One retry in the same session, else prose-only.
const RULES_DIR = process.env.RELIEF_RULES_DIR || path.join(REPO, 'engine', 'rules');
const REJECTED_DIR = path.join(REPO, 'factory', 'rules_rejected');

function pyEngine(args, { timeout = 4 * 60 * 1000 } = {}) {
  return spawnSync('python3', args, { cwd: path.join(REPO, 'engine'), encoding: 'utf8', timeout,
    env: { ...process.env, PYTHONPATH: path.join(REPO, 'engine') } });
}
function ruleCheck(ruleFile, dirs) {
  const r = pyEngine([path.join(REPO, 'factory', 'tools', 'rulecheck.py'), ruleFile, ...dirs]);
  try { return JSON.parse(r.stdout.trim().split('\n').pop()); } catch { return dirs.map((d) => ({ dir: d, status: 'BLOCKED', measured: (r.stderr || '').slice(-300) })); }
}

function validateRule(ruleFile, sentDir, goodFig, library) {
  const v = { sent: null, good: null, library: [], ok: false, why: '' };
  if (!fs.existsSync(ruleFile)) { v.why = 'rule file was not written'; return v; }
  const syn = pyEngine(['-c', 'import ast,sys; ast.parse(open(sys.argv[1]).read())', ruleFile]);
  if (syn.status !== 0) { v.why = `syntax error: ${(syn.stderr || '').trim().split('\n').slice(-2).join(' ')}`; return v; }
  let goodDir = null;
  if (goodFig && fs.existsSync(goodFig)) {
    goodDir = path.join(path.dirname(goodFig), 'build');
    const b = pyEngine(['-m', 'relief.build', goodFig, goodDir]);
    if (!fs.existsSync(path.join(goodDir, 'build.json'))) v.good = { status: 'MISSING', measured: `corrected figure did not build: ${(b.stderr || b.stdout || '').slice(-200)}` };
  }
  const dirs = [sentDir, ...(goodDir && !v.good ? [goodDir] : []), ...library.filter((d) => path.resolve(d) !== path.resolve(sentDir))];
  const res = ruleCheck(ruleFile, dirs);
  v.sent = res[0];
  if (goodDir && !v.good) v.good = res[1];
  v.library = res.slice(goodDir && res[1]?.dir === goodDir ? 2 : 1);
  const passes = [v.good, ...v.library].filter((x) => x && x.status === 'PASS' && x.applicable);
  const crashed = res.filter((x) => x.status === 'BLOCKED');
  if (v.sent?.status !== 'FAIL') v.why = `the check must FAIL on the sent-back plate but returned ${v.sent?.status}${v.sent?.applicable === false ? ' (not applicable)' : ''}: ${v.sent?.measured}`;
  else if (!passes.length) v.why = `the check never PASSes on a plate that obeys the note (corrected figure: ${v.good ? v.good.status + ' ' + v.good.measured : 'not written'})`;
  else if (crashed.length) v.why = `the check crashed on ${crashed.length} plate(s): ${crashed[0].measured}`;
  else v.ok = true;
  v.passed_on = passes.map((x) => x.dir);
  return v;
}

export async function runRuleCompiler(sentDir, workdir, { id, note, library = [] } = {}) {
  sentDir = rel(sentDir); workdir = rel(workdir); fs.mkdirSync(workdir, { recursive: true }); fs.mkdirSync(RULES_DIR, { recursive: true });
  const t0 = Date.now();
  const out = path.join(RULES_DIR, `${id}.py`);
  const goodFig = path.join(workdir, 'good', 'figure.py');
  fs.rmSync(out, { force: true }); fs.rmSync(path.join(workdir, 'good'), { recursive: true, force: true });
  fs.mkdirSync(path.dirname(goodFig), { recursive: true });
  const files = ['build.json', 'braille.json', 'figure.py'].map((f) => path.join(sentDir, f)).filter((f) => fs.existsSync(f));
  const prompt = `Compile this teacher send-back note into rule ${id}.\n- Teacher's note (verbatim): ${JSON.stringify(note)}\n` +
    `- Sent-back plate build outputs (open them): ${files.join(', ')}\n` +
    `- Write the check to exactly: ${out}  (RULE_ID = "${id}", NOTE = the note verbatim)\n` +
    `- Write the corrected figure.py to exactly: ${goodFig}\n` +
    `Or, if the note cannot be checked by machine, write nothing and reply NOT_CHECKABLE: <why>.`;
  const sysFile = systemPromptFile('rule-compiler');
  const results = []; let attempts = [], model = null, sessionId = null, val = null, status = 'invalid', reason = '';
  try {
    const c = await callDroid({ prompt, sysFile, effort: process.env.RELIEF_EFFORT_RULE_COMPILER || EFFORT['rule-compiler'], auto: 'low', cwd: REPO, removeTools: TRACER_NO_TOOLS });
    attempts = c.attempts; model = c.model;
    if (c.r?.result) { results.push(c.r.result); sessionId = c.r.result.session_id; }
    const reply = String(c.r?.result?.result || '');
    if (!c.r) reason = 'droid exec failed for every model';
    else if (/NOT_CHECKABLE/.test(reply) && !fs.existsSync(out)) { status = 'not_checkable'; reason = (reply.match(/NOT_CHECKABLE:?\s*(.*)/) || [])[1]?.slice(0, 300) || 'not checkable by machine'; }
    else {
      if (fs.existsSync(out)) fs.writeFileSync(out, stripFences(fs.readFileSync(out, 'utf8')));
      if (fs.existsSync(goodFig)) fs.writeFileSync(goodFig, stripFences(fs.readFileSync(goodFig, 'utf8')));
      val = validateRule(out, sentDir, goodFig, library);
      if (!val.ok && sessionId) {
        log(`rule ${id} failed validation, retrying once:`, val.why);
        const r2 = await execDroid({ prompt: `Validation failed: ${val.why}.\nResults: sent-back plate ${JSON.stringify(val.sent)}; corrected figure ${JSON.stringify(val.good)}; library ${JSON.stringify(val.library.slice(0, 6))}.\n` +
          `Fix ${out} (and ${goodFig} if the corrected figure does not obey the note or does not build) so the check FAILs on the sent-back plate and PASSes on the corrected one. Or reply NOT_CHECKABLE: <why>.`,
          sysFile, model: c.model === 'default' ? '' : c.model, effort: EFFORT['rule-compiler'], auto: 'low', cwd: REPO, sessionId, env: c.env, removeTools: TRACER_NO_TOOLS });
        attempts.push(summ(r2, c.model, 'validation-retry'));
        if (r2.result) results.push(r2.result);
        const reply2 = String(r2.result?.result || '');
        if (/NOT_CHECKABLE/.test(reply2)) { status = 'not_checkable'; reason = (reply2.match(/NOT_CHECKABLE:?\s*(.*)/) || [])[1]?.slice(0, 300) || 'not checkable'; }
        else {
          if (fs.existsSync(out)) fs.writeFileSync(out, stripFences(fs.readFileSync(out, 'utf8')));
          val = validateRule(out, sentDir, goodFig, library);
        }
      }
      if (status !== 'not_checkable') { status = val.ok ? 'compiled' : 'invalid'; reason = val.ok ? '' : val.why; }
    }
  } finally { fs.rmSync(sysFile, { force: true }); }
  let code = null, rejected = null;
  if (fs.existsSync(out)) code = fs.readFileSync(out, 'utf8');
  if (status !== 'compiled' && fs.existsSync(out)) { // never run an unproven check: keep it for the record, outside engine/rules
    fs.mkdirSync(REJECTED_DIR, { recursive: true }); rejected = path.join(REJECTED_DIR, `${id}.py`); fs.renameSync(out, rejected);
  }
  const rec = { role: 'rule-compiler', droid: '.factory/droids/rule-compiler.md', ok: status === 'compiled', status, id, note,
    checkable: status !== 'not_checkable', validated: status === 'compiled', reason, code_path: status === 'compiled' ? out : rejected, code,
    corrected_figure: fs.existsSync(goodFig) ? goodFig : null, validation: val, model, session_id: sessionId,
    sessions: results.map((r) => r.session_id), usage: usageOf(results), wall_ms: Date.now() - t0, attempts, finished: new Date().toISOString() };
  writeLog(workdir, 'rule-compiler', rec);
  return rec;
}

// ---------------------------------------------------------------- CLI
function flags(argv) {
  const pos = [], f = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) { f[argv[i].slice(2)] = argv[i + 1]; i++; } else pos.push(argv[i]);
  }
  return { pos, f };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [role, ...rest] = process.argv.slice(2);
  const { pos, f } = flags(rest);
  let rec;
  if (role === 'tracer' && pos.length >= 2) rec = await runTracer(pos[0], pos[1], { feedback: f.feedback, prev: f.prev, question: f.question, version: f.v && Number(f.v) });
  else if (role === 'triage' && pos.length >= 2) rec = await runTriage(pos[0], pos[1], { question: f.question });
  else if (role === 'evidence' && pos.length >= 1) rec = await runEvidenceCheck(pos[0], { original: f.original, question: f.question });
  else if (role === 'rule-compiler' && pos.length >= 2 && f.id && f.note) rec = await runRuleCompiler(pos[0], pos[1], { id: f.id, note: f.note, library: (f.library || '').split(',').filter(Boolean) });
  else {
    console.error('usage: run.mjs tracer <figure.png> <outdir> [--feedback evidence.json] [--prev figure.py] [--question q] [--v N]\n' +
      '       run.mjs triage <figure.png> <outdir> [--question q]\n       run.mjs evidence <plate_outdir> --original <png> [--question q]\n' +
      '       run.mjs rule-compiler <sent_plate_outdir> <workdir> --id L<n> --note "..." [--library d1,d2]');
    process.exit(2);
  }
  const { attempts, ...brief } = rec;
  console.log(JSON.stringify({ ...brief, result: rec.result }, null, 2));
  process.exit(rec.ok ? 0 : 1);
}
