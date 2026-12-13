// Runs lane ENGINE's CLI (python3 -m relief.build / relief.inspect) inside one persistent Vercel Sandbox.
// First run pip-installs engine/requirements.txt; the persistent sandbox snapshots on stop, so later runs skip it.
// Fallback: run locally (PYTHONPATH=engine) and say so in the result (where: 'local').
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { Sandbox } from '@vercel/sandbox';
import { sandboxCreds } from './env.mjs';
import { APP_DIR, log } from './lib.mjs';

const ENGINE = path.join(APP_DIR, 'engine');
const SB_NAME = process.env.RELIEF_SANDBOX_NAME || 'relief-engine';
const REMOTE = '/vercel/relief';
let sbPromise = null;
let engineHash = null;

function engineFiles() {
  const out = [];
  const walk = (d) => {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, f.name);
      if (f.isDirectory()) { if (!/^(__pycache__|\.|node_modules|examples|tests?)/.test(f.name)) walk(p); }
      else if (/\.(py|txt|json|ttf|otf|tbl|cti|uti|dis)$/.test(f.name)) out.push(p);
    }
  };
  walk(ENGINE);
  return out;
}

async function getSandbox() {
  if (!sbPromise) sbPromise = (async () => {
    const t0 = Date.now();
    const sb = await Sandbox.getOrCreate({
      ...sandboxCreds(), name: SB_NAME, resume: true, timeout: 45 * 60 * 1000, resources: { vcpus: 4 },
      keepLastSnapshots: { count: 1, deleteEvicted: true },
    });
    log(`sandbox ${SB_NAME} ready in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    return sb;
  })().catch((e) => { sbPromise = null; throw e; });
  return sbPromise;
}

async function sh(sb, cmd, timeoutMs = 10 * 60 * 1000) {
  const r = await sb.runCommand('bash', ['-lc', cmd], { timeoutMs });
  return { code: r.exitCode, out: await r.stdout(), err: await r.stderr() };
}

async function syncEngine(sb) {
  const files = engineFiles();
  const h = crypto.createHash('sha1');
  for (const f of files) h.update(f).update(fs.readFileSync(f));
  const hash = h.digest('hex').slice(0, 12);
  if (hash === engineHash) return;
  if (files.length) await sb.writeFiles(files.map((f) => ({ path: `${REMOTE}/engine/${path.relative(ENGINE, f)}`, content: fs.readFileSync(f) })));
  const req = path.join(ENGINE, 'requirements.txt');
  if (fs.existsSync(req)) {
    const rh = crypto.createHash('sha1').update(fs.readFileSync(req)).digest('hex').slice(0, 10);
    const t0 = Date.now();
    const r = await sh(sb, `test -f ${REMOTE}/.req-${rh} || (pip3 install --user --break-system-packages -q -r ${REMOTE}/engine/requirements.txt && touch ${REMOTE}/.req-${rh})`, 15 * 60 * 1000);
    if (r.code !== 0) throw new Error('pip install failed: ' + (r.err || r.out).slice(-500));
    log(`sandbox deps ok (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  }
  engineHash = hash;
}

let chain = Promise.resolve();
const serial = (fn) => { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; };

// Upload localIn files to the sandbox job dir, run cmd there, download all files of outDir back to localOut.
async function runInSandbox({ job, inputs, cmd, localOut }) {
  const sb = await getSandbox();
  await serial(() => syncEngine(sb));
  const jd = `${REMOTE}/jobs/${job}`;
  await sb.writeFiles(Object.entries(inputs).map(([rel, local]) => ({ path: `${jd}/${rel}`, content: fs.readFileSync(local) })));
  const t0 = Date.now();
  const r = await sh(sb, `cd ${jd} && export PYTHONPATH=${REMOTE}/engine MPLBACKEND=Agg && ${cmd}`);
  const ms = Date.now() - t0;
  const ls = await sh(sb, `cd ${jd}/out 2>/dev/null && find . -maxdepth 1 -type f -printf '%f\\n'`);
  fs.mkdirSync(localOut, { recursive: true });
  const names = ls.out.split('\n').filter(Boolean);
  for (const n of names) {
    const buf = await sb.readFileToBuffer({ path: `${jd}/out/${n}` });
    if (buf) fs.writeFileSync(path.join(localOut, n), buf);
  }
  return { where: 'sandbox', sandbox: SB_NAME, code: r.code, stdout: r.out.slice(-3000), stderr: r.err.slice(-3000), ms, files: names };
}

function runLocal({ inputs, cmd, localOut }) {
  return new Promise((resolve) => {
    const jd = fs.mkdtempSync(path.join(localOut, '..', '.job-'));
    for (const [rel, local] of Object.entries(inputs)) { fs.mkdirSync(path.dirname(path.join(jd, rel)), { recursive: true }); fs.copyFileSync(local, path.join(jd, rel)); }
    fs.mkdirSync(path.join(jd, 'out'), { recursive: true });
    for (const f of fs.existsSync(localOut) ? fs.readdirSync(localOut) : []) fs.copyFileSync(path.join(localOut, f), path.join(jd, 'out', f));
    const t0 = Date.now();
    const ch = spawn('nice', ['-n', '10', 'bash', '-lc', cmd], { cwd: jd, env: { ...process.env, PYTHONPATH: ENGINE, MPLBACKEND: 'Agg' } });
    let out = '', err = '';
    ch.stdout.on('data', (d) => (out += d)); ch.stderr.on('data', (d) => (err += d));
    ch.on('close', (code) => {
      fs.mkdirSync(localOut, { recursive: true });
      const names = fs.readdirSync(path.join(jd, 'out'));
      for (const n of names) fs.copyFileSync(path.join(jd, 'out', n), path.join(localOut, n));
      fs.rmSync(jd, { recursive: true, force: true });
      resolve({ where: 'local', code, stdout: out.slice(-3000), stderr: err.slice(-3000), ms: Date.now() - t0, files: names });
    });
  });
}

async function run(spec) {
  if (process.env.RELIEF_LOCAL_ENGINE !== '1') {
    try { return await runInSandbox(spec); } catch (e) {
      log('sandbox failed, falling back to local:', e.message?.slice(0, 200));
      const r = await runLocal(spec); r.sandbox_error = e.message?.slice(0, 300); return r;
    }
  }
  return runLocal(spec);
}

// build: figure.py -> outDir/{heightmap.npy, plate.pdf, plate.stl, preview.png, fingertip.png, braille.json}
export function build({ job, figurePy, outDir }) {
  return run({ job, inputs: { 'figure.py': figurePy }, cmd: 'mkdir -p out && python3 -m relief.build figure.py out', localOut: outDir });
}

// inspect: outDir (+ original) -> outDir/evidence.json + overlay_*.png. Re-uploads the build outputs (sandbox may have resumed).
export function inspect({ job, outDir, original }) {
  const inputs = {};
  for (const f of fs.readdirSync(outDir)) if (/^(heightmap\.npy|features\.npy|build\.json|plate\.(pdf|stl)|preview\.png|fingertip\.png|braille\.json|figure\.py|meta\.json)$/.test(f)) inputs[`out/${f}`] = path.join(outDir, f);
  if (original) inputs['original.png'] = original;
  return run({ job, inputs, cmd: `python3 -m relief.inspect out${original ? ' --original original.png' : ''}`, localOut: outDir });
}

// transcriber helper: UEB via the engine's braille module (or python louis) inside the same sandbox.
export function braille({ job, labelsJson, outDir }) {
  const py = `import json,sys\nlabels=json.load(open('labels.json'))\ntry:\n    from relief import braille as B\n    f=(lambda s: B.to_unicode(B.encode(s))) if hasattr(B,'encode') and hasattr(B,'to_unicode') else None\nexcept Exception: f=None\nif f is None:\n    try:\n        import louis\n        f=lambda s: louis.translateString(['en-ueb-g1.ctb'], s)\n    except Exception: f=None\nout=[]\nfor s in labels:\n    try: b=f(s) if f else None\n    except Exception as e: b=None\n    out.append({'text':s,'braille':b if isinstance(b,str) else (json.dumps(b) if b is not None else None)})\nimport os\nos.makedirs('out',exist_ok=True)\njson.dump({'labels':out,'engine':bool(f)},open('out/braille_key.json','w'),ensure_ascii=False,indent=1)\n`;
  const tmp = path.join(outDir, '.ueb.py'); fs.mkdirSync(outDir, { recursive: true }); fs.writeFileSync(tmp, py);
  return run({ job, inputs: { 'labels.json': labelsJson, 'ueb.py': tmp }, cmd: 'python3 ueb.py', localOut: outDir }).finally(() => fs.rmSync(tmp, { force: true }));
}

export async function stopSandbox() {
  if (!sbPromise) return;
  try { const sb = await sbPromise; await sb.stop(); log('sandbox stopped (filesystem snapshotted)'); } catch (e) { log('sandbox stop:', e.message); }
}
