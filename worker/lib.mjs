// RELIEF worker library: Board (named roles), Blob storage (contract layout), plate records + events.
import './env.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { board } from '@vercel/board';
import { put, list, del } from '@vercel/blob';
import { APP_DIR, TEAM } from './env.mjs';

export { APP_DIR };
export const RUNS = path.join(APP_DIR, 'runs');
export const PUBLIC_URL = process.env.RELIEF_PUBLIC_URL || 'https://relief-tawny.vercel.app';
export const CHANNEL_ROOT = process.env.RELIEF_CHANNEL_ROOT || 'relief/';
export const STEPS = ['triage', 'trace', 'braille', 'build', 'inspect', 'approve', 'publish'];
export const ROLE_OF = { triage: 'triage', trace: 'tracer', braille: 'transcriber', build: 'builder', inspect: 'inspector', approve: 'tvi', publish: 'publisher' };
export const MAX_LOOPS = 2;

export const team = board({ team: TEAM });
const handles = {};
export const as = (role) => (handles[role] ??= team.as(role));

export const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

// ---------------------------------------------------------------- Blob
export async function putFile(pathname, body, contentType) {
  const r = await put(pathname, body, {
    access: 'public', addRandomSuffix: false, allowOverwrite: true, contentType, cacheControlMaxAge: 60,
  });
  return r.url;
}
export const putJson = (pathname, obj) => putFile(pathname, JSON.stringify(obj, null, 2), 'application/json');
// Immutable revision next to an overwritten JSON (public CDN caches overwrites 60-100 s); keep the newest `keep`.
export async function putRev(prefix, obj, keep = 3) {
  const url = await putJson(`${prefix}${Date.now()}.json`, obj);
  try {
    const revs = (await listBlobs(prefix)).sort((a, b) => (a.pathname > b.pathname ? -1 : 1));
    if (revs.length > keep) await del(revs.slice(keep).map((b) => b.url));
  } catch (e) { log('rev prune', prefix, e.message); }
  return url;
}
// relief/rules.json + relief/rules/rev/<ms>.json
export async function putRules(obj) { const url = await putJson('relief/rules.json', obj); await putRev('relief/rules/rev/', obj); return url; }
const CT = { '.png': 'image/png', '.pdf': 'application/pdf', '.stl': 'model/stl', '.json': 'application/json', '.py': 'text/x-python', '.npy': 'application/octet-stream', '.txt': 'text/plain', '.brf': 'text/plain' };
export const ctype = (f) => CT[path.extname(f).toLowerCase()] || 'application/octet-stream';

export async function listBlobs(prefix) {
  const out = []; let cursor;
  do { const r = await list({ prefix, cursor, limit: 1000 }); out.push(...r.blobs); cursor = r.hasMore ? r.cursor : undefined; } while (cursor);
  return out;
}
export async function fetchJson(url) {
  const r = await fetch(url + (url.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' });
  if (!r.ok) throw new Error(`GET ${url} -> ${r.status}`);
  return r.json();
}
export { del };

// ---------------------------------------------------------------- plate records (worker is the single writer)
const plateCache = new Map();
const platePath = (id) => path.join(RUNS, id, 'plate.json');
export function loadPlate(id) {
  if (plateCache.has(id)) return plateCache.get(id);
  const p = JSON.parse(fs.readFileSync(platePath(id), 'utf8'));
  plateCache.set(id, p); return p;
}
export async function loadPlateRemote(id) {
  if (fs.existsSync(platePath(id))) return loadPlate(id);
  const b = (await listBlobs(`relief/plates/${id}/plate.json`))[0];
  if (!b) throw new Error('no plate ' + id);
  const p = await fetchJson(b.url); fs.mkdirSync(path.dirname(platePath(id)), { recursive: true });
  fs.writeFileSync(platePath(id), JSON.stringify(p, null, 2)); plateCache.set(id, p); return p;
}
const saveChain = new Map();
export function savePlate(p) {
  p.updated = new Date().toISOString();
  fs.mkdirSync(path.dirname(platePath(p.id)), { recursive: true });
  fs.writeFileSync(platePath(p.id), JSON.stringify(p, null, 2));
  plateCache.set(p.id, p);
  // serialize uploads per plate so an older write never lands after a newer one
  const prev = saveChain.get(p.id) || Promise.resolve();
  const next = prev.catch(() => {}).then(async () => {
    const obj = plateCache.get(p.id);
    await putJson(`relief/plates/${p.id}/plate.json`, obj);
    await putRev(`relief/plates/${p.id}/rev/`, obj); // immutable copy: the CDN serves overwritten JSON stale
  });
  saveChain.set(p.id, next);
  return next;
}
export async function flushSaves() { await Promise.allSettled([...saveChain.values()]); }

export function event(p, { actor, type, text, task, data }) {
  const e = { t: new Date().toISOString(), actor, type, text };
  if (task) e.board_task = task;
  if (data) e.data = data;
  p.events.push(e);
  return e;
}
export function setState(p, state) { p.state = state; }

// Board write + plate event in one call. `fn` does the Board action and may return a message id.
export async function act(p, { actor, type, text, task, data }, fn) {
  let res;
  if (fn) res = await fn();
  const id = task || res?.id || res?.task?.id;
  event(p, { actor, type, text, task: id, data });
  await savePlate(p);
  return res;
}

export async function reply(p, role, taskId, text, type = 'message', data) {
  const msg = await as(role).reply(taskId, text.slice(0, 9900));
  event(p, { actor: role, type, text: text.length > 600 ? text.slice(0, 600) + ' ...' : text, task: taskId, data: { message: msg.id, ...(data || {}) } });
  await savePlate(p);
  return msg;
}

// ---------------------------------------------------------------- lease keeper (leases <= 5 min)
export async function withLease(claim, fn) {
  const iv = setInterval(() => { claim.renew(300).catch((e) => log('renew failed', claim.task.id, e.code || e.message)); }, 90_000);
  try { return await fn(); } finally { clearInterval(iv); }
}

export const plateUrl = (id) => `${PUBLIC_URL}/plate/${id}`;
export const traceUrl = (id) => `${PUBLIC_URL}/trace/${id}`;
export const vdir = (id, v) => path.join(RUNS, id, `v${v}`);
