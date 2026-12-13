// "Every send-back becomes a regression test": compile a learned rule into code (rule-compiler droid), then sweep it
// over the library (published / approved / awaiting-approval plates) and reopen every plate that violates it.
//   node worker/rules.mjs compile <ruleId> --plate <plateId> [--v N] [--dry]      (compile + sweep; --dry = report only)
//   node worker/rules.mjs sweep <ruleId> [--dry] [--ws <wsId>]                    (re-sweep an already compiled rule)
// Writes factory/rules.json (+ Blob relief/rules.json and relief/rules/rev/<ms>.json); see RULES_UI.md.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { as, log, putFile, putRules, listBlobs, loadPlateRemote, savePlate, act, event, reply, vdir, APP_DIR, RUNS } from './lib.mjs';
import * as engine from './engine.mjs';

const FACTORY = path.join(APP_DIR, 'factory');
const RULES_FILE = process.env.RELIEF_RULES_FILE || path.join(FACTORY, 'rules.json'); // override = offline test, no upload
const RULES_DIR = process.env.RELIEF_RULES_DIR || path.join(APP_DIR, 'engine', 'rules');
const LIBRARY_STATES = new Set(['published', 'approved', 'awaiting_approval']);
const NEEDED = ['build.json', 'braille.json', 'heightmap.npy', 'features.npy'];
const short = (s, n = 280) => String(s || '').replace(/\s+/g, ' ').slice(0, n);
const latest = (p) => p.versions[p.versions.length - 1];
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

function run(cmd, argv, { timeoutMs = 15 * 60 * 1000, env = {} } = {}) {
  return new Promise((resolve) => {
    const ch = spawn(cmd, argv, { cwd: APP_DIR, env: { ...process.env, ...env } });
    let out = '', err = '';
    const to = setTimeout(() => ch.kill('SIGTERM'), timeoutMs);
    ch.stdout.on('data', (d) => (out += d)); ch.stderr.on('data', (d) => (err += d));
    ch.on('close', (code) => { clearTimeout(to); resolve({ code, out, err }); });
  });
}
const parseLast = (s) => { try { return JSON.parse(s.slice(s.indexOf('{'))); } catch {} try { return JSON.parse(s.trim().split('\n').pop()); } catch { return null; } };

// ---------------------------------------------------------------- rules.json
export function readRules() { const r = readJson(RULES_FILE, []); return Array.isArray(r) ? r : r.rules || []; }
export async function updateRule(id, patch) {
  const rules = readRules();
  const r = rules.find((x) => x.id === id);
  if (r) Object.assign(r, patch);
  for (const x of rules) { x.plate ??= x.plates?.[0]; x.checkable ??= null; x.validated ??= false; }
  fs.writeFileSync(RULES_FILE, JSON.stringify(rules, null, 2));
  if (!process.env.RELIEF_RULES_FILE) { try { await putRules(rules); } catch (e) { log('rules upload', e.message); } }
  return r;
}

// ---------------------------------------------------------------- library
async function libraryPlates({ ws, exclude = [] } = {}) {
  const blobs = await listBlobs('relief/plates/');
  const ids = [...new Set(blobs.filter((b) => /\/plate\.json$/.test(b.pathname)).map((b) => b.pathname.split('/')[2]))];
  const out = [];
  for (const id of ids) {
    if (exclude.includes(id)) continue;
    let p; try { p = await loadPlateRemote(id); } catch { continue; }
    if (ws && p.wsId !== ws) continue;
    if (!LIBRARY_STATES.has(p.state) || !latest(p)) continue;
    if (p.state === 'awaiting_approval' && p.board?.gate?.step !== 'approve') continue; // a triage/inspect question, not a finished plate
    out.push(p);
  }
  return out;
}

async function fetchTo(url, file) {
  const r = await fetch(url + (url.includes('?') ? '&' : '?') + 't=' + Date.now());
  if (!r.ok) throw new Error(`GET ${url} -> ${r.status}`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
}

// Build outputs of the plate's latest version: the worker's local copy, else rebuild figure.py in the Sandbox.
async function ensureOutputs(p) {
  const ver = latest(p); const dir = vdir(p.id, ver.v);
  if (NEEDED.every((f) => fs.existsSync(path.join(dir, f)))) return { dir, how: 'cached' };
  if (!fs.existsSync(path.join(dir, 'figure.py'))) await fetchTo(ver.figure_py_url, path.join(dir, 'figure.py'));
  const r = await engine.build({ job: `${p.id}/v${ver.v}-sweep`, figurePy: path.join(dir, 'figure.py'), outDir: dir });
  return { dir, how: r.where === 'sandbox' ? 'rebuilt in Vercel Sandbox' : 'rebuilt locally' };
}
async function ensureOriginal(p) {
  const f = path.join(RUNS, p.id, 'original.png');
  if (fs.existsSync(f)) return;
  const b = (await listBlobs(`relief/plates/${p.id}/original.png`))[0];
  if (b) await fetchTo(b.url, f);
}

async function checkDirs(ruleFile, dirs) {
  if (!dirs.length) return [];
  const r = await run('python3', [path.join(FACTORY, 'tools', 'rulecheck.py'), ruleFile, ...dirs], { env: { PYTHONPATH: path.join(APP_DIR, 'engine') } });
  try { return JSON.parse(r.out.trim().split('\n').pop()); } catch { throw new Error('rulecheck failed: ' + short(r.err, 300)); }
}

async function tviFree(id, role) {
  for (let i = 0; i < 15; i++) {
    try { return await as(role).tasks.claim(id, { lease: 120 }); } catch (e) {
      if (!['task_waiting', 'task_claimed'].includes(e.code)) throw e;
      await new Promise((s) => setTimeout(s, 1500));
    }
  }
  throw new Error('could not claim ' + id);
}

// One violating plate: Board message + reopen trace -> build -> inspect with the rule failure as feedback.
async function reopenForRule(p, rule, res, reloop) {
  const ver = latest(p); const dir = vdir(p.id, ver.v);
  const check = { id: `rule_${rule.id}`, name: `learned rule ${rule.id}`, group: 'learned rules', status: 'FAIL', measured: res.measured, detail: res.detail, rule: `teacher send-back ${rule.id}: ${rule.note}` };
  const feedback = `LEARNED RULE ${rule.id} (teacher's send-back of ${rule.plate}: "${rule.note}") FAILS on v${ver.v}: ${res.measured}. ${res.detail || ''} Fix only this; keep every other check passing.`;
  const fb = path.join(dir, `evidence_rule_${rule.id}.json`);
  fs.writeFileSync(fb, JSON.stringify({ verdict: 'FAIL', checks: [...(ver.evidence?.checks || []), check], summary: `Learned rule ${rule.id} FAILS on v${ver.v}: ${res.measured}`, feedback_for_tracer: feedback }, null, 2));
  await ensureOriginal(p);
  const msg = `**Regression sweep:** learned rule ${rule.id} ("${short(rule.note, 160)}", compiled from ${rule.by || 'the teacher'}'s send-back of ${rule.plate}) **FAILS** on this plate v${ver.v}: ${short(res.measured, 300)}.\nReopening: trace v${ver.v + 1} -> build -> inspect, with the rule's failure as feedback. Code: ${rule.code_url}`;
  const data = { rule: rule.id, v: ver.v, measured: res.measured, detail: res.detail, code_url: rule.code_url };
  const gate = p.board?.gate;
  p.loops = 0;
  if (gate?.step === 'approve') {
    await act(p, { actor: 'inspector', type: 'rule_regression', text: msg, task: gate.id, data }, () => as('inspector').reply(gate.id, msg));
    await act(p, { actor: 'intake', type: 'rule_regression', text: `Lifted the approval hold on v${ver.v}: learned rule ${rule.id} regression`, task: gate.id, data }, () => as('intake').tasks.unblock(gate.id));
    const c = await tviFree(gate.id, 'inspector');
    await act(p, { actor: 'inspector', type: 'rule_regression', text: `Withdrew v${ver.v} from approval: fails learned rule ${rule.id}`, task: gate.id, data }, () => c.fail(`Learned rule ${rule.id} regression: ${short(res.measured, 400)}`));
    p.board.gate = null;
    await reloop(p, { feedbackFile: fb, cause: 'rule_regression', why: feedback, target: { step: 'approve', id: gate.id }, newInspect: true });
  } else { // published / approved: approve + publish are completed, so a fresh chain ends in a new approval
    const anchor = p.board.tasks.publish || p.board.tasks.approve;
    await act(p, { actor: 'inspector', type: 'rule_regression', text: msg, task: anchor, data }, () => as('inspector').reply(anchor, msg));
    await reloop(p, { feedbackFile: fb, cause: 'rule_regression', why: feedback, target: { fresh: true }, newInspect: true });
  }
  p.rule_regressions = (p.rule_regressions || []).concat({ rule: rule.id, v: ver.v, measured: res.measured, t: new Date().toISOString() });
  await savePlate(p);
}

// Re-run one compiled rule over the library. dry = only measure and record.
export async function sweep(ruleId, { ws, exclude = [], dry = false, reloop } = {}) {
  const rule = readRules().find((r) => r.id === ruleId);
  const ruleFile = path.join(RULES_DIR, `${ruleId}.py`);
  if (!rule || !fs.existsSync(ruleFile)) throw new Error(`rule ${ruleId} is not compiled`);
  const t0 = Date.now();
  const plates = await libraryPlates({ ws, exclude });
  const dirs = [], how = {};
  for (const p of plates) { try { const o = await ensureOutputs(p); dirs.push([p, o.dir]); how[p.id] = o.how; } catch (e) { log('sweep outputs', p.id, e.message); } }
  const res = await checkDirs(ruleFile, dirs.map(([, d]) => d));
  const s = { checked: 0, passed: 0, not_applicable: 0, violated: [], blocked: [], results: [], scope: ws || 'library', dry, at: new Date().toISOString() };
  for (const [i, [p]] of dirs.entries()) {
    const r = res[i]; if (!r || r.status === 'MISSING') continue;
    s.checked++;
    s.results.push({ plate: p.id, v: latest(p).v, state: p.state, status: r.status, applicable: r.applicable, measured: r.measured, outputs: how[p.id] });
    if (r.status === 'PASS') { s.passed++; if (!r.applicable) s.not_applicable++; } else if (r.status === 'FAIL') s.violated.push(p.id); else s.blocked.push(p.id);
  }
  s.ms = Date.now() - t0;
  await updateRule(ruleId, { sweep: s });
  log(`sweep ${ruleId}: checked ${s.checked}, passed ${s.passed} (${s.not_applicable} n/a), violated ${s.violated.join(',') || '-'}${dry ? ' (dry)' : ''}`);
  if (!dry && reloop) {
    for (const id of s.violated) {
      const p = await loadPlateRemote(id);
      try { await reopenForRule(p, { ...rule, ...readRules().find((r) => r.id === ruleId) }, s.results.find((x) => x.plate === id), reloop); }
      catch (e) { log('sweep reopen', id, e.stack?.split('\n').slice(0, 3).join(' ')); event(p, { actor: 'inspector', type: 'rule_regression', text: `Reopen for rule ${ruleId} failed: ${short(e.message)}` }); await savePlate(p); }
    }
  }
  return s;
}

// After a send-back: compile the new rule, validate it, publish its code, then sweep (unless not checkable / invalid).
export async function compileAndSweep({ p, rule, sentDir, taskId, scope, dry = false, reloop }) {
  const work = path.join(RUNS, 'rules', rule.id);
  if (p) { event(p, { actor: 'factory', type: 'rule_compiling', text: `rule-compiler droid is turning ${rule.id} into an executable check`, data: { rule: rule.id } }); await savePlate(p); }
  const lib = await libraryPlates({ ws: scope, exclude: p ? [p.id] : [] }).catch(() => []);
  const libDirs = lib.map((x) => vdir(x.id, latest(x).v)).filter((d) => fs.existsSync(path.join(d, 'build.json')));
  const r = await run('node', [path.join(FACTORY, 'run.mjs'), 'rule-compiler', sentDir, work, '--id', rule.id, '--note', rule.note, '--library', libDirs.join(',')], { timeoutMs: 20 * 60 * 1000 });
  const rec = parseLast(r.out) || { status: 'invalid', reason: short(r.err, 300), checkable: true, validated: false };
  let code_url = null;
  if (rec.code) code_url = await putFile(`relief/rules/${rule.id}${rec.validated ? '' : '.rejected'}.py`, rec.code, 'text/x-python');
  const v = rec.validation || {};
  const patch = { plate: rule.plates?.[0] || p?.id, checkable: rec.checkable !== false, validated: !!rec.validated, status: rec.status, reason: rec.reason || '',
    code_url, compiled_at: new Date().toISOString(), compiler: { session: rec.session_id, model: rec.model, ms: rec.wall_ms, credits: rec.usage?.factory_credits },
    validation: rec.validation ? { sent_back: v.sent && { status: v.sent.status, measured: v.sent.measured }, corrected: v.good && { status: v.good.status, measured: v.good.measured }, passed_on: (v.passed_on || []).map((d) => path.relative(RUNS, d)) } : null,
    sweep: rec.validated ? { checked: 0, passed: 0, violated: [], pending: true } : null };
  const full = await updateRule(rule.id, patch);
  const text = rec.status === 'compiled' ? `Compiled ${rule.id} into code (${code_url}). Validated: FAILs on the sent-back plate (${short(v.sent?.measured, 120)}), PASSes on ${v.good?.status === 'PASS' ? 'the corrected figure' : (v.passed_on || []).length + ' obeying plate(s)'}. Sweeping the library.`
    : rec.status === 'not_checkable' ? `${rule.id} is NOT_CHECKABLE by machine (${short(rec.reason, 200)}): it stays a prose rule for the tracer.`
    : `${rule.id} could not be proven against the send-back (${short(rec.reason, 200)}): kept prose-only.`;
  if (p) {
    if (taskId) { try { await reply(p, 'inspector', taskId, `**Rule compiler:** ${text}`, 'rule_compiled', { rule: rule.id, status: rec.status, code_url }); } catch (e) { log('rule reply', e.message); } }
    else event(p, { actor: 'factory', type: 'rule_compiled', text, data: { rule: rule.id, status: rec.status, code_url } });
    await savePlate(p);
  }
  log(`rule ${rule.id}: ${rec.status}${rec.reason ? ' - ' + short(rec.reason, 160) : ''}`);
  if (!rec.validated) return { rule: full, rec };
  const s = await sweep(rule.id, { ws: scope, exclude: p ? [p.id] : [], dry, reloop });
  if (p) {
    const t = `Regression sweep of ${rule.id} over ${s.checked} library plate(s): ${s.passed} passed, ${s.violated.length} violated${s.violated.length ? ' (' + s.violated.join(', ') + ') - reopened with the rule as feedback' : ''}.`;
    if (taskId) { try { await reply(p, 'inspector', taskId, t, 'rule_sweep', { rule: rule.id, sweep: { checked: s.checked, passed: s.passed, violated: s.violated } }); } catch (e) { log('sweep reply', e.message); } }
    else { event(p, { actor: 'factory', type: 'rule_sweep', text: t }); await savePlate(p); }
  }
  return { rule: readRules().find((x) => x.id === rule.id), rec, sweep: s };
}

if (process.argv[1] && path.resolve(process.argv[1]) === new URL(import.meta.url).pathname) {
  const [cmd, id, ...rest] = process.argv.slice(2); const f = {};
  for (let i = 0; i < rest.length; i++) if (rest[i].startsWith('--')) f[rest[i].slice(2)] = (rest[i + 1] && !rest[i + 1].startsWith('--')) ? rest[++i] : true;
  const rule = readRules().find((r) => r.id === id);
  if (!rule) { console.error('usage: rules.mjs compile|sweep <ruleId> [--plate id --v N] [--dry] [--ws wsId]'); process.exit(2); }
  let out;
  if (cmd === 'sweep') out = await sweep(id, { ws: f.ws, dry: true });
  else if (cmd === 'compile') {
    const plateId = f.plate || rule.plates?.[0];
    const v = Number(f.v || 1);
    out = await compileAndSweep({ p: null, rule, sentDir: vdir(plateId, v), scope: f.ws, dry: true });
  }
  console.log(JSON.stringify(out, null, 2));
  process.exit(0);
}
