#!/usr/bin/env node
// RELIEF worker: claims ready Board tasks per role and runs them.
//   node worker/worker.mjs [--ws <wsId>] [--until-settled] [--timeout <min>] [--concurrency 3]
// Roles: triage (triage droid), tracer (tracer droid -> figure.py), transcriber (UEB key), builder (relief.build in
// Vercel Sandbox), inspector (relief.inspect in Sandbox + independent evidence-check droid), publisher.
// The TVI (human) acts through the web app: /api/approve and /api/sendback write relief/requests/*.json to Blob;
// this worker polls them and performs the Board actions as profile `tvi` (see WEB_API.md).
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import {
  team, as, log, putFile, putJson, putRules, listBlobs, fetchJson, del, loadPlate, loadPlateRemote, savePlate, flushSaves, event, act,
  reply, withLease, plateUrl, vdir, ctype, APP_DIR, RUNS, CHANNEL_ROOT, MAX_LOOPS, ROLE_OF,
} from './lib.mjs';
import * as engine from './engine.mjs';
import { intake } from './intake.mjs';
import { compileAndSweep } from './rules.mjs';

const args = process.argv.slice(2); const F = {};
for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) F[args[i].slice(2)] = (args[i + 1] && !args[i + 1].startsWith('--')) ? args[++i] : true;
const CONC = Math.min(3, Number(F.concurrency || 3));
const WS = F.ws || null;
const FACTORY = path.join(APP_DIR, 'factory');
const SETTLED = new Set(['awaiting_approval', 'described', 'published', 'approved']);

// ---------------------------------------------------------------- helpers
function runNode(script, argv, { timeoutMs = 20 * 60 * 1000 } = {}) {
  return new Promise((resolve) => {
    const ch = spawn('node', [script, ...argv], { cwd: APP_DIR, env: process.env });
    let out = '', err = '';
    const to = setTimeout(() => ch.kill('SIGTERM'), timeoutMs);
    ch.stdout.on('data', (d) => (out += d)); ch.stderr.on('data', (d) => (err += d));
    ch.on('close', (code) => {
      clearTimeout(to);
      let json = null; try { json = JSON.parse(out.slice(out.indexOf('{'))); } catch {}
      resolve({ code, json, out: out.slice(-2000), err: err.slice(-2000) });
    });
  });
}
const factory = (role, argv) => runNode(path.join(FACTORY, 'run.mjs'), [role, ...argv]);
const rel = (f) => path.relative(APP_DIR, f);
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const latest = (p) => p.versions[p.versions.length - 1];
const short = (s, n = 280) => (s || '').replace(/\s+/g, ' ').slice(0, n);
const droidMeta = (j) => j && { session: j.session_id, model: j.model, ms: j.wall_ms, ok: j.ok, error: j.error || undefined, usage: j.usage };

async function uploadDir(p, v, dir, names) {
  const urls = {};
  for (const n of names) {
    const f = path.join(dir, n);
    if (!fs.existsSync(f)) continue;
    urls[n] = await putFile(`relief/plates/${p.id}/v${v}/${n}`, fs.readFileSync(f), ctype(n));
  }
  return urls;
}

// UEB Grade 1 fallback (letters, digits with number sign, capitals, common punctuation) as Unicode braille.
const L = 'a1b12c14d145e15f124g1245h125i24j245k13l123m134n1345o135p1234q12345r1235s234t2345u136v1236w2456x1346y13456z1356';
const DOTS = {}; for (const m of L.matchAll(/([a-z])(\d+)/g)) DOTS[m[1]] = m[2];
const cell = (d) => String.fromCharCode(0x2800 + [...d].reduce((a, c) => a | (1 << (Number(c) - 1)), 0));
function ueb1(s) {
  let out = '', num = false;
  for (const ch of s) {
    if (/[0-9]/.test(ch)) { if (!num) { out += cell('3456'); num = true; } out += cell(DOTS['jabcdefghi'[Number(ch)]]); continue; }
    if (ch === '.' && num) { out += cell('256'); continue; }
    num = false;
    if (/[A-Z]/.test(ch)) { out += cell('6') + cell(DOTS[ch.toLowerCase()]); continue; }
    if (DOTS[ch]) { out += cell(DOTS[ch]); continue; }
    out += ({ ' ': '⠀', ',': cell('2'), '.': cell('256'), '-': cell('36'), '=': cell('5') + cell('2356'), '+': cell('5') + cell('235'), '^': cell('35'), '(': cell('5') + cell('126'), ')': cell('5') + cell('345') })[ch] ?? cell('2346');
  }
  return out;
}

// ---------------------------------------------------------------- Board plumbing for loops
async function createTask(p, { step, v, text, needs, cause }) {
  const labels = { step, plate: p.id, ws: p.wsId, ...(v ? { v: String(v) } : {}), ...(cause ? { cause } : {}) };
  const { task } = await as('intake').tasks.create(p.board.channel, { text, labels, needs });
  p.board.history.push({ step, v, id: task.id, cause, t: new Date().toISOString() });
  event(p, { actor: 'intake', type: cause === 'rule_regression' ? 'rule_regression' : 'task_created', text: `Board task created: ${step}${v ? ' v' + v : ''}${needs?.length ? ' (needs ' + needs.length + ')' : ''}`, task: task.id, data: { step, v, cause } });
  return task.id;
}

let pauseInspect = 0; // pause inspect claims while a reopen + needs swap is in flight

// Re-trace: new trace vN + build vN tasks; `target` (failed inspect or approve task) is reopened to wait for them.
async function reloop(p, { feedbackFile, cause, why, target, newInspect }) {
  pauseInspect++;
  try {
    const v = latest(p).v + 1;
    p.pending_feedback = { v, file: rel(feedbackFile), cause };
    const tag = `${p.title} (${p.id})`;
    const tr = await createTask(p, { step: 'trace', v, cause, text: `trace v${v} ${tag} - REOPENED after ${cause === 'teacher_sendback' ? 'teacher send-back' : cause === 'rule_regression' ? 'learned-rule regression sweep' : 'inspector FAIL'}: ${short(why, 600)}` });
    const bu = await createTask(p, { step: 'build', v, cause, needs: [tr], text: `build v${v} ${tag} in a Vercel Sandbox.` });
    let waitOn = bu;
    if (newInspect) {
      waitOn = await createTask(p, { step: 'inspect', v, cause, needs: [bu], text: `inspect v${v} ${tag}: re-run every check on the re-traced plate.` });
      p.board.tasks.inspect = waitOn;
    }
    const I = as('intake');
    if (target.fresh) { // finished chain (published): a new approve + publish wait for the re-inspection
      const ap = await createTask(p, { step: 'approve', v, cause, needs: [waitOn], text: `approve v${v} ${tag}: teacher reviews the plate re-made for a learned rule. ${plateUrl(p.id)}` });
      const pu = await createTask(p, { step: 'publish', v, cause, needs: [ap], text: `publish v${v} ${tag}: publish the approved plate to the library.` });
      Object.assign(p.board.tasks, { approve: ap, publish: pu });
      p.state = 'reopened'; await savePlate(p);
      return;
    }
    await act(p, { actor: 'intake', type: cause === 'rule_regression' ? 'rule_regression' : 'reopened', text: `Reopened ${target.step}: now waits for trace v${v} -> build v${v}${newInspect ? ' -> inspect v' + v : ''}`, task: target.id }, async () => {
      await I.tasks.reopen(target.id);
      await I.tasks.needs(target.id, [waitOn]);
    });
    p.state = 'reopened';
    await savePlate(p);
  } finally { pauseInspect--; }
}

// ---------------------------------------------------------------- role handlers
const handlers = {
  async triage(claim, p) {
    const dir = path.join(RUNS, p.id, 'triage');
    await reply(p, 'triage', claim.task.id, 'Triage droid (.factory/droids/triage.md) is reading the figure.');
    const r = await factory('triage', [path.join(RUNS, p.id, 'original.png'), dir]);
    let t = r.json?.result || readJson(path.join(dir, 'triage.json'));
    if (!t) t = { decision: 'MAKE', kind: 'other', title: p.title, reason: `triage droid unavailable (${short(r.err || r.out, 120)}); defaulting to MAKE`, description: '' };
    p.triage = { ...t, droid: droidMeta(r.json) };
    if (t.title) p.title = t.title;
    p.kind = t.kind || p.kind; p.description = t.description || p.description;
    if (t.decision === 'DESCRIBE') {
      await act(p, { actor: 'triage', type: 'completed', text: `DESCRIBE (${t.kind}): ${short(t.reason)}`, task: claim.task.id }, () => claim.complete(`DESCRIBE: ${short(t.reason)}\n\n${t.description}`));
      p.state = 'described';
      for (const step of ['trace', 'braille', 'build', 'inspect', 'approve', 'publish']) {
        await act(p, { actor: 'intake', type: 'canceled', text: `Canceled ${step}: triage chose a text description`, task: p.board.tasks[step] }, () => as('intake').tasks.cancel(p.board.tasks[step], `triage: DESCRIBE - ${short(t.reason, 200)}`));
      }
      return;
    }
    if (t.decision === 'ASK') {
      p.ask = t.question_for_teacher; p.state = 'awaiting_approval'; p.board.gate = { step: 'triage', id: claim.task.id, kind: 'needs_input' };
      await act(p, { actor: 'triage', type: 'blocked', text: `ASK teacher: ${t.question_for_teacher}`, task: claim.task.id, data: { kind: 'needs_input' } }, () => claim.block(`Teacher decision needed: ${t.question_for_teacher}`, { kind: 'needs_input' }));
      return;
    }
    await act(p, { actor: 'triage', type: 'completed', text: `MAKE ${t.kind}: ${short(t.reason)}`, task: claim.task.id, data: { key_facts: t.key_facts } }, () => claim.complete(`MAKE (${t.kind}) - ${short(t.reason)}. Key facts: ${(t.key_facts || []).join('; ')}`));
  },

  async trace(claim, p, labels) {
    const v = Number(labels.v || (p.versions.length + 1));
    const dir = vdir(p.id, v); fs.mkdirSync(dir, { recursive: true });
    p.state = 'tracing'; await savePlate(p);
    const prev = p.versions.find((x) => x.v === v - 1);
    const argv = [path.join(RUNS, p.id, 'original.png'), dir, '--v', String(v)];
    const q = [p.triage?.key_facts?.length ? 'Key facts: ' + p.triage.key_facts.join('; ') : '', p.teacher_hint ? 'Teacher: ' + p.teacher_hint : ''].filter(Boolean).join(' | ');
    if (q) argv.push('--question', q);
    if (prev && p.pending_feedback?.v === v) argv.push('--feedback', path.join(APP_DIR, p.pending_feedback.file), '--prev', path.join(vdir(p.id, v - 1), 'figure.py'));
    await reply(p, 'tracer', claim.task.id, `Tracer droid writing figure.py v${v}${prev ? ' (fixing v' + (v - 1) + ' with the inspector/teacher feedback)' : ''}. Lease renewed every 90 s while it works.`);
    const r = await factory('tracer', argv);
    const fig = path.join(dir, 'figure.py');
    if (!fs.existsSync(fig) || r.code !== 0) {
      const why = short(r.json?.error || r.err || r.out, 400);
      p.trace_failures = (p.trace_failures || 0) + 1;
      await act(p, { actor: 'tracer', type: 'failed', text: `Tracer failed: ${why}`, task: claim.task.id }, () => claim.fail(`tracer droid failed: ${why}`));
      if (p.trace_failures <= 1) await act(p, { actor: 'intake', type: 'reopened', text: 'Reopened trace for one retry', task: claim.task.id }, () => as('intake').tasks.reopen(claim.task.id));
      else { p.state = 'awaiting_approval'; p.needs_human = `tracer failed twice: ${why}`; await savePlate(p); }
      return;
    }
    const figure_py_url = await putFile(`relief/plates/${p.id}/v${v}/figure.py`, fs.readFileSync(fig), 'text/x-python');
    const ver = { v, figure_py_url, trace: { droid: droidMeta(r.json), cause: p.pending_feedback?.v === v ? p.pending_feedback.cause : 'first' }, created: new Date().toISOString() };
    p.versions = p.versions.filter((x) => x.v !== v).concat(ver).sort((a, b) => a.v - b.v);
    const lines = fs.readFileSync(fig, 'utf8').split('\n').length;
    let diff = '';
    if (prev) {
      const a = new Set(fs.readFileSync(path.join(vdir(p.id, v - 1), 'figure.py'), 'utf8').split('\n'));
      const b = fs.readFileSync(fig, 'utf8').split('\n');
      const added = b.filter((l) => !a.has(l)); const removed = [...a].filter((l) => !b.includes(l));
      diff = ` Diff vs v${v - 1}: +${added.length} / -${removed.length} lines.\n\`\`\`diff\n${removed.slice(0, 8).map((l) => '- ' + l).join('\n')}\n${added.slice(0, 8).map((l) => '+ ' + l).join('\n')}\n\`\`\``;
      ver.diff = { added: added.length, removed: removed.length, sample_added: added.slice(0, 12), sample_removed: removed.slice(0, 12) };
    }
    await reply(p, 'tracer', claim.task.id, `figure.py v${v} written (${lines} lines, droid session ${r.json?.session_id || '?'}, ${Math.round((r.json?.wall_ms || 0) / 1000)} s): ${figure_py_url}${diff}`, 'artifact', { v, figure_py_url });
    await act(p, { actor: 'tracer', type: 'completed', text: `figure.py v${v} ready - handing off to transcriber + builder`, task: claim.task.id }, () => claim.complete(`figure.py v${v}: ${figure_py_url}`));
  },

  async braille(claim, p) {
    const v = latest(p)?.v || 1;
    const dir = vdir(p.id, v);
    const src = fs.readFileSync(path.join(dir, 'figure.py'), 'utf8');
    const labels = [];
    for (const m of src.matchAll(/title\s*=\s*(["'])(.*?)\1/g)) labels.push(m[2]);
    for (const m of src.matchAll(/\.label\(\s*(["'])(.*?)\1/g)) labels.push(m[2]);
    const uniq = [...new Set(labels)];
    const lf = path.join(dir, 'labels.json'); fs.writeFileSync(lf, JSON.stringify(uniq));
    let key = null, where = 'worker (UEB grade 1 table)';
    try {
      const r = await engine.braille({ job: `${p.id}/v${v}-braille`, labelsJson: lf, outDir: dir });
      const k = readJson(path.join(dir, 'braille_key.json'));
      if (k?.engine && k.labels.every((x) => x.braille)) { key = k.labels; where = `engine relief.braille in ${r.where === 'sandbox' ? 'Vercel Sandbox' : 'local fallback'}`; }
    } catch (e) { log('braille engine:', e.message); }
    if (!key) key = uniq.map((t) => ({ text: t, braille: ueb1(t) }));
    fs.writeFileSync(path.join(dir, 'braille_key.json'), JSON.stringify({ labels: key, where }, null, 1));
    const url = await putFile(`relief/plates/${p.id}/v${v}/braille_key.json`, fs.readFileSync(path.join(dir, 'braille_key.json')), 'application/json');
    latest(p).braille_key_url = url;
    const table = `| print | UEB |\n|---|---|\n${key.map((k) => `| ${k.text} | ${k.braille} |`).join('\n')}`;
    await reply(p, 'transcriber', claim.task.id, `Braille key (${key.length} labels, ${where}):\n\n${table}`, 'artifact', { braille_key_url: url });
    await act(p, { actor: 'transcriber', type: 'completed', text: `Braille key: ${key.length} labels`, task: claim.task.id }, () => claim.complete(`UEB key for ${key.length} labels: ${url}`));
  },

  async build(claim, p, labels) {
    const v = Number(labels.v || latest(p).v);
    const ver = p.versions.find((x) => x.v === v) || latest(p);
    const dir = vdir(p.id, ver.v);
    p.state = 'building'; await savePlate(p);
    await reply(p, 'builder', claim.task.id, `Running \`python3 -m relief.build figure.py\` (v${ver.v}) in Vercel Sandbox.`);
    const r = await engine.build({ job: `${p.id}/v${ver.v}`, figurePy: path.join(dir, 'figure.py'), outDir: dir });
    const ok = r.code === 0 && fs.existsSync(path.join(dir, 'plate.pdf'));
    const urls = await uploadDir(p, ver.v, dir, ['plate.pdf', 'plate.stl', 'preview.png', 'fingertip.png', 'braille.json']);
    Object.assign(ver, { pdf_url: urls['plate.pdf'], stl_url: urls['plate.stl'], preview_url: urls['preview.png'], fingertip_url: urls['fingertip.png'], braille_url: urls['braille.json'] });
    ver.build = { where: r.where, sandbox: r.sandbox, ms: r.ms, code: r.code, sandbox_error: r.sandbox_error };
    const whereTxt = r.where === 'sandbox' ? `Vercel Sandbox \`${r.sandbox}\`` : `LOCAL fallback (sandbox error: ${short(r.sandbox_error, 120)})`;
    if (!ok) {
      const ev = { verdict: 'FAIL', checks: [{ id: 'build', name: 'relief.build runs', status: 'FAIL', measured: short(r.stderr || r.stdout, 600), rule: 'figure.py must build' }],
        summary: 'relief.build crashed', feedback_for_tracer: `relief.build failed on your figure.py: ${short(r.stderr || r.stdout, 800)}. Fix the error.` };
      fs.writeFileSync(path.join(dir, 'evidence.json'), JSON.stringify(ev, null, 2));
      ver.build_error = short(r.stderr || r.stdout, 800);
      await reply(p, 'builder', claim.task.id, `Build FAILED in ${whereTxt} (exit ${r.code}):\n\`\`\`\n${short(r.stderr || r.stdout, 1200)}\n\`\`\`\nHanding the error to the inspector.`);
      await act(p, { actor: 'builder', type: 'completed', text: `build v${ver.v} crashed (exit ${r.code}); evidence = FAIL`, task: claim.task.id }, () => claim.complete(`BUILD ERROR (exit ${r.code}) - see thread`));
      return;
    }
    await reply(p, 'builder', claim.task.id, `Built v${ver.v} in ${whereTxt} in ${(r.ms / 1000).toFixed(1)} s.\n- swell-paper PDF: ${urls['plate.pdf']}\n- STL: ${urls['plate.stl']}\n- preview: ${urls['preview.png']}\n- fingertip view: ${urls['fingertip.png']}`, 'artifact', { v: ver.v, ...urls });
    await act(p, { actor: 'builder', type: 'completed', text: `plate v${ver.v} built (${whereTxt.replace(/`/g, '')}) - handing off to inspector`, task: claim.task.id }, () => claim.complete(`plate v${ver.v}: ${urls['plate.pdf']}`));
  },

  async inspect(claim, p) {
    const ver = latest(p); const dir = vdir(p.id, ver.v);
    p.state = 'inspecting'; await savePlate(p);
    let engineEv = null, where = 'n/a';
    if (!ver.build_error) {
      await reply(p, 'inspector', claim.task.id, `Inspecting v${ver.v}: \`python3 -m relief.inspect\` in Vercel Sandbox, then the independent evidence-check droid (never sees the tracer's reasoning).`);
      try { fs.rmSync(path.join(dir, 'evidence.json'), { force: true }); } catch {}
      const r = await engine.inspect({ job: `${p.id}/v${ver.v}`, outDir: dir, original: path.join(RUNS, p.id, 'original.png') });
      where = r.where;
      engineEv = readJson(path.join(dir, 'evidence.json')) || { verdict: 'BLOCKED', checks: [{ id: 'inspect', name: 'relief.inspect runs', status: 'BLOCKED', measured: short(r.stderr || r.stdout, 400), rule: 'inspector must run' }], summary: 'relief.inspect did not produce evidence.json' };
    } else engineEv = readJson(path.join(dir, 'evidence.json'));
    // independent droid review
    let review = null, rj = null;
    // The independent droid confirms plates the deterministic checks pass (or could not decide). An engine FAIL already
    // reopens the trace, so we do not spend ~5 min of droid time re-confirming it.
    if (!ver.build_error && engineEv.verdict !== 'FAIL') {
      await reply(p, 'inspector', claim.task.id, `Deterministic checks: ${engineEv.verdict}. Handing to the independent evidence-check droid (.factory/droids/evidence-check.md) for a second opinion.`);
      const rr = await factory('evidence', [dir, '--original', path.join(RUNS, p.id, 'original.png')]);
      rj = rr.json; review = rr.json?.result || readJson(path.join(dir, 'review.json'));
    }
    const rank = { PASS: 0, BLOCKED: 1, FAIL: 2 };
    let verdict = engineEv.verdict;
    if (review?.verdict && rank[review.verdict] > rank[verdict]) verdict = review.verdict;
    const overlays = fs.readdirSync(dir).filter((f) => /^overlay_.*\.png$/.test(f));
    const urls = await uploadDir(p, ver.v, dir, ['evidence.json', 'review.json', ...overlays]);
    const checks = (engineEv.checks || []).map((c) => ({ ...c, image_url: c.image ? urls[c.image] : undefined }));
    const feedback = [engineEv.feedback_for_tracer, review?.feedback_for_tracer || review?.next_action].filter(Boolean).join(' | ');
    ver.evidence = { verdict, engine_verdict: engineEv.verdict, checks, summary: engineEv.summary, feedback_for_tracer: feedback, review: review && { ...review, droid: droidMeta(rj) }, evidence_url: urls['evidence.json'], review_url: urls['review.json'], overlays: overlays.map((o) => urls[o]), where };
    const table = `**Evidence v${ver.v}: ${verdict}** (engine ${engineEv.verdict}${review ? `, evidence-check droid ${review.verdict}` : ''})\n\n| check | status | measured | rule |\n|---|---|---|---|\n` +
      checks.map((c) => `| ${c.name || c.id} | ${c.status} | ${short(String(c.measured ?? ''), 90)} | ${short(c.rule, 60)} |`).join('\n') +
      (review?.checks?.length ? `\n\nDroid review: ${short(review.summary || review.next_action || '', 300)}` : '') +
      (verdict !== 'PASS' && feedback ? `\n\nFeedback for tracer: ${short(feedback, 600)}` : '') +
      (overlays.length ? `\n\nOverlays: ${overlays.map((o) => urls[o]).join(' ')}` : '') + `\n\nPlate: ${plateUrl(p.id)}`;
    await reply(p, 'inspector', claim.task.id, table, 'evidence', { v: ver.v, verdict, evidence_url: urls['evidence.json'] });

    if (verdict === 'PASS') {
      await act(p, { actor: 'inspector', type: 'completed', text: `PASS v${ver.v}: ${short(engineEv.summary)}`, task: claim.task.id }, () => claim.complete(`PASS v${ver.v}: ${short(engineEv.summary)}`));
      const ap = p.board.tasks.approve;
      let ca = null;
      for (let i = 0; i < 10 && !ca; i++) { try { ca = await as('inspector').tasks.claim(ap, { lease: 60 }); } catch (e) { if (e.code !== 'task_waiting') throw e; await new Promise((s) => setTimeout(s, 1000)); } }
      await act(p, { actor: 'inspector', type: 'blocked', text: `Handed to the teacher: approve task blocked (kind approval)`, task: ap, data: { kind: 'approval' } }, () => ca.block(`Awaiting TVI approval of plate v${ver.v} (all checks PASS). Review: ${plateUrl(p.id)}`, { kind: 'approval' }));
      p.board.gate = { step: 'approve', id: ap, kind: 'approval' };
      p.state = 'awaiting_approval'; await savePlate(p);
      return;
    }
    // FAIL / BLOCKED
    const fbFile = path.join(dir, 'evidence_feedback.json');
    fs.writeFileSync(fbFile, JSON.stringify({ ...engineEv, verdict, feedback_for_tracer: feedback || engineEv.summary }, null, 2));
    if (verdict === 'FAIL' && p.loops < MAX_LOOPS) {
      p.loops++;
      await act(p, { actor: 'inspector', type: 'failed', text: `FAIL v${ver.v} (loop ${p.loops}/${MAX_LOOPS}): ${short(feedback || engineEv.summary)}`, task: claim.task.id, data: { overlays: ver.evidence.overlays } },
        () => claim.fail(`FAIL v${ver.v}: ${short(feedback || engineEv.summary, 800)}`));
      await reloop(p, { feedbackFile: fbFile, cause: 'inspect_fail', why: feedback || engineEv.summary, target: { step: 'inspect', id: claim.task.id } });
      return;
    }
    p.board.gate = { step: 'inspect', id: claim.task.id, kind: 'needs_input' };
    p.needs_human = verdict === 'FAIL' ? `still failing after ${MAX_LOOPS} re-traces` : 'a check could not run (BLOCKED)';
    await act(p, { actor: 'inspector', type: 'blocked', text: `BLOCKED for the teacher: ${p.needs_human}`, task: claim.task.id, data: { kind: 'needs_input' } },
      () => claim.block(`Teacher decision needed: ${p.needs_human}. Evidence: ${plateUrl(p.id)}`, { kind: 'needs_input' }));
    p.state = 'awaiting_approval'; await savePlate(p);
  },

  async publish(claim, p) {
    p.state = 'published'; p.published = new Date().toISOString();
    await reply(p, 'publisher', claim.task.id, `Published v${latest(p)?.v} to the library: ${plateUrl(p.id)}`);
    await act(p, { actor: 'publisher', type: 'published', text: `Published v${latest(p)?.v}`, task: claim.task.id }, () => claim.complete(`published: ${plateUrl(p.id)}`));
  },
};

// ---------------------------------------------------------------- teacher requests (from the web app via Blob)
async function tviClaim(id) {
  for (let i = 0; i < 15; i++) {
    try { return await as('tvi').tasks.claim(id, { lease: 120 }); } catch (e) {
      if (!['task_waiting', 'task_claimed'].includes(e.code)) throw e;
      await new Promise((s) => setTimeout(s, 1500));
    }
  }
  throw new Error('could not claim ' + id);
}

async function handleRequest(req) {
  const p = await loadPlateRemote(req.plateId);
  const gate = p.board.gate;
  const by = req.by || 'TVI';
  if (!gate) { log(`request ${req.action} for ${p.id} ignored: no open gate (state ${p.state})`); event(p, { actor: 'tvi', type: 'note', text: `${req.action} ignored: nothing awaiting the teacher` }); await savePlate(p); return; }
  const I = as('intake');
  await act(p, { actor: 'tvi', type: 'unblocked', text: `${by} answered the ${gate.kind} hold`, task: gate.id }, () => I.tasks.unblock(gate.id));
  const c = await tviClaim(gate.id);
  event(p, { actor: 'tvi', type: 'claimed', text: `${by} claimed ${gate.step}`, task: gate.id });
  p.board.gate = null;
  if (req.action === 'approve') {
    const note = req.note ? ` - "${req.note}"` : '';
    if (gate.step === 'triage') {
      p.teacher_hint = req.note || 'make it';
      await act(p, { actor: 'tvi', type: 'approved', text: `Teacher chose MAKE${note}`, task: gate.id }, () => c.complete(`Teacher: MAKE${note}`));
      p.state = 'queued'; await savePlate(p); return;
    }
    await act(p, { actor: 'tvi', type: 'approved', text: `Approved by ${by}${note}`, task: gate.id }, () => c.complete(`Approved by ${by}${note}`));
    if (gate.step === 'inspect') { // teacher overrode the checks: also settle the approve task
      const ca = await tviClaim(p.board.tasks.approve);
      await act(p, { actor: 'tvi', type: 'approved', text: `Approved by ${by} (override after checks)${note}`, task: p.board.tasks.approve }, () => ca.complete(`Approved by ${by} over the evidence${note}`));
    }
    p.state = 'approved'; p.approved = { by, note: req.note || '', t: new Date().toISOString(), v: latest(p)?.v };
    await savePlate(p);
    return;
  }
  // send back
  const note = req.note || 'Teacher sent it back without a note';
  await act(p, { actor: 'tvi', type: 'sent_back', text: `Sent back by ${by}: "${note}"`, task: gate.id }, () => c.fail(`Sent back by ${by}: ${note}`));
  if (gate.step === 'triage') {
    p.state = 'described';
    for (const step of ['trace', 'braille', 'build', 'inspect', 'approve', 'publish']) await act(p, { actor: 'intake', type: 'canceled', text: `Canceled ${step}: teacher chose a description`, task: p.board.tasks[step] }, () => I.tasks.cancel(p.board.tasks[step], 'teacher chose DESCRIBE'));
    await savePlate(p); return;
  }
  // learn a rule from the note (tactile-rules skill), then re-trace with it
  let rule = null;
  const lr = await runNode(path.join(FACTORY, 'learn.mjs'), ['--note', note, '--plate', p.id, '--by', by], { timeoutMs: 120000 });
  rule = lr.json || null;
  if (rule) {
    event(p, { actor: 'factory', type: 'rule_learned', text: `Learned rule ${rule.id || ''}: ${short(rule.rule || rule.text || note, 200)}`, data: rule });
    try {
      const rulesFile = [path.join(APP_DIR, 'factory', 'rules.json')].find((f) => fs.existsSync(f));
      if (rulesFile) await putRules(readJson(rulesFile));
    } catch (e) { log('rules upload', e.message); }
  }
  const ver = latest(p); const dir = vdir(p.id, ver.v);
  const fbFile = path.join(dir, 'evidence_feedback.json');
  const ev = ver.evidence || {};
  fs.writeFileSync(fbFile, JSON.stringify({ verdict: 'FAIL', checks: [...(ev.checks || []), { id: 'teacher', name: 'Teacher review', status: 'FAIL', measured: note, rule: rule ? `learned rule ${rule.id || ''}` : 'TVI judgment' }],
    summary: `Teacher sent it back: ${note}`, feedback_for_tracer: `TEACHER: ${note}${rule ? ` (now rule ${rule.id || ''} in tactile-rules: ${rule.rule || ''})` : ''}` }, null, 2));
  p.loops = 0;
  p.sent_back = (p.sent_back || []).concat({ by, note, v: ver.v, t: new Date().toISOString(), rule });
  if (gate.step === 'approve') await reloop(p, { feedbackFile: fbFile, cause: 'teacher_sendback', why: note, target: { step: 'approve', id: gate.id }, newInspect: true });
  else await reloop(p, { feedbackFile: fbFile, cause: 'teacher_sendback', why: note, target: { step: 'inspect', id: gate.id } });
  p.state = 'sent_back'; await savePlate(p);
  // every new machine-checkable rule becomes code (rule-compiler droid) and is swept over the library, in the background
  if (rule && !rule.duplicate) {
    const job = compileAndSweep({ p, rule: { ...rule, by }, sentDir: dir, taskId: gate.id, scope: req.scope || undefined, reloop })
      .catch((e) => log('rule compile/sweep failed', rule.id, e.stack?.split('\n').slice(0, 3).join(' ')));
    background.add(job); job.finally(() => background.delete(job));
  }
}
const background = new Set();

let lastReqPoll = 0;
const seenReq = new Set();
// Web app (lane WEB, web/lib/inbox.ts) writes relief/inbox/<kind>-<ts>-<rid>.json {id, kind, t, ...payload};
// worker/approve.mjs writes relief/requests/<ts>-<plate>-<action>.json {action, ...}. Both are handled here.
async function webIntake(req) {
  const dir = path.join(RUNS, 'uploads', String(Date.now())); fs.mkdirSync(dir, { recursive: true });
  if (req.sample) return intake([path.join(FACTORY, 'samples', 'worksheet-1')], { title: req.title || 'Sample worksheet', by: req.by || 'teacher' });
  const files = [];
  const list = req.figures || (req.file_url ? [{ url: req.file_url, name: req.filename, type: req.content_type }] : []);
  for (const [i, f] of list.entries()) {
    const r = await fetch(f.url); const buf = Buffer.from(await r.arrayBuffer());
    const stem = `fig${i + 1}_${(f.name || 'figure').replace(/\.[^.]+$/, '').replace(/[^a-z0-9]+/gi, '_').slice(0, 40)}`;
    if (/pdf/i.test(f.type || '') || /\.pdf$/i.test(f.name || '')) {
      const pdf = path.join(dir, stem + '.pdf'); fs.writeFileSync(pdf, buf);
      await new Promise((res) => spawn('pdftoppm', ['-png', '-r', '110', '-f', '1', '-l', '1', '-singlefile', pdf, path.join(dir, stem)]).on('close', res));
      if (fs.existsSync(path.join(dir, stem + '.png'))) files.push(path.join(dir, stem + '.png'));
    } else { fs.writeFileSync(path.join(dir, stem + '.png'), buf); files.push(path.join(dir, stem + '.png')); }
  }
  if (!files.length) throw new Error('intake request had no usable figure');
  return intake(files, { title: req.title, wsId: req.wsId, by: req.by || 'teacher' });
}

async function pollRequests() {
  if (Date.now() - lastReqPoll < 4000) return; lastReqPoll = Date.now();
  let blobs = [];
  try { blobs = [...await listBlobs('relief/inbox/'), ...await listBlobs('relief/requests/')]; } catch (e) { log('requests list', e.message); return; }
  blobs = blobs.filter((b) => b.pathname.endsWith('.json') && !seenReq.has(b.pathname));
  for (const b of blobs.sort((a, z) => (a.uploadedAt > z.uploadedAt ? 1 : -1))) {
    let req; try { req = await fetchJson(b.url); } catch { continue; }
    const action = req.action || req.kind;
    if (action !== 'intake' && WS && !String(req.plateId || '').endsWith(WS.split('-').pop())) continue; // another worksheet's worker
    seenReq.add(b.pathname);
    await del(b.url).catch(() => {});
    try {
      if (action === 'intake') { const ws = await webIntake(req); log('intake from web:', ws.id); continue; }
      if (action === 'approve' || action === 'sendback') { log(`request: ${action} ${req.plateId}`); await handleRequest({ ...req, action, by: req.by === 'tvi' ? 'TVI' : req.by }); }
    } catch (e) { log('request failed', action, req.plateId, e.message); }
  }
}

// ---------------------------------------------------------------- main loop
const inflight = new Map();
const ORDER = ['publish', 'inspect', 'build', 'braille', 'trace', 'triage'];
let stopping = false;

async function tryClaim() {
  for (const step of ORDER) {
    if (step === 'inspect' && pauseInspect) continue;
    const role = ROLE_OF[step];
    let claim = null;
    try {
      claim = await as(role).tasks.claim({ channel: CHANNEL_ROOT, label: { step, ...(WS ? { ws: WS } : {}) }, lease: 300 });
    } catch (e) { if (!['nothing_ready', 'timeout'].includes(e.code)) log('claim', step, e.code || e.message); continue; }
    if (!claim) continue;
    return { claim, step, role };
  }
  return null;
}

async function runJob({ claim, step, role }) {
  const labels = claim.task.labels || {};
  const p = await loadPlateRemote(labels.plate);
  event(p, { actor: role, type: 'claimed', text: `${role} claimed ${step}${labels.v ? ' v' + labels.v : ''}`, task: claim.task.id, data: { lease_until: claim.until } });
  await savePlate(p);
  log(`${role} claimed ${step}${labels.v ? ' v' + labels.v : ''} ${p.id}`);
  try {
    await withLease(claim, () => handlers[step](claim, p, labels));
  } catch (e) {
    log(`${step} ${p.id} crashed:`, e.stack?.split('\n').slice(0, 3).join(' '));
    try { await act(p, { actor: role, type: 'failed', text: `${step} crashed: ${short(e.message)}`, task: claim.task.id }, () => claim.fail(`worker error: ${short(e.message, 500)}`)); } catch {}
  }
}

function summary() {
  const ids = fs.existsSync(RUNS) ? fs.readdirSync(RUNS).filter((d) => fs.existsSync(path.join(RUNS, d, 'plate.json'))) : [];
  const rows = ids.map((id) => loadPlate(id)).filter((p) => !WS || p.wsId === WS);
  console.log(`\n--- ${new Date().toLocaleTimeString()}  in flight: ${[...inflight.keys()].join(', ') || '-'}`);
  for (const p of rows) {
    const v = latest(p); const e = p.events[p.events.length - 1];
    console.log(`${p.id.padEnd(30)} ${String(p.state).padEnd(18)} v${v?.v ?? 0} ${(v?.evidence?.verdict || '').padEnd(7)} loops=${p.loops} | ${e?.actor}: ${short(e?.text, 70)}`);
  }
  return rows;
}

async function main() {
  const t0 = Date.now(); const timeoutMs = Number(F.timeout || 40) * 60_000;
  let lastSum = 0, idleSince = null;
  process.on('SIGINT', () => { stopping = true; log('stopping after in-flight jobs (leases are released on exit)'); });
  log(`worker up: concurrency ${CONC}, channel ${CHANNEL_ROOT}${WS ? ' ws=' + WS : ''}`);
  while (!stopping) {
    await pollRequests();
    let claimed = false;
    while (inflight.size < CONC) {
      const job = await tryClaim();
      if (!job) break;
      claimed = true;
      const key = job.claim.task.id;
      inflight.set(`${job.step}:${job.claim.task.labels?.plate}`, runJob(job).finally(() => inflight.delete(`${job.step}:${job.claim.task.labels?.plate}`)));
    }
    if (Date.now() - lastSum > 15000) { lastSum = Date.now(); const rows = summary();
      if (F['until-settled'] && WS && rows.length && !inflight.size && rows.every((p) => SETTLED.has(p.state))) {
        idleSince ??= Date.now();
        if (Date.now() - idleSince > 10000) { log('all plates settled'); break; }
      } else idleSince = null;
    }
    if (Date.now() - t0 > timeoutMs) { log('timeout reached'); break; }
    if (!claimed) await new Promise((s) => setTimeout(s, inflight.size ? 2000 : 3000));
  }
  await Promise.allSettled([...inflight.values(), ...background]);
  await flushSaves();
  summary();
  await engine.stopSandbox();
  process.exit(0);
}
main();
