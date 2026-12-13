#!/usr/bin/env node
// Teacher actions, the same way the web app sends them: write a request to Blob; the worker performs the Board actions.
//   node worker/approve.mjs approve  <plateId> [--note "..."] [--by "Ms. Rivera, TVI"]
//   node worker/approve.mjs sendback <plateId> --note "Braille labels must sit above the bars" [--scope <wsId>]  (scope: limit the learned-rule sweep to one worksheet; default = whole library)
// Library use (web): see WEB_API.md - requestAction({ action, plateId, note, by }).
import { putJson } from './lib.mjs';

export async function requestAction({ action, plateId, note = '', by = 'TVI', scope }) {
  if (!['approve', 'sendback'].includes(action)) throw new Error('action must be approve|sendback');
  const t = new Date().toISOString();
  const url = await putJson(`relief/requests/${Date.now()}-${plateId}-${action}.json`, { action, plateId, note, by, t, ...(scope ? { scope } : {}) });
  return { ok: true, queued: url };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [action, plateId, ...rest] = process.argv.slice(2); const f = {};
  for (let i = 0; i < rest.length; i++) if (rest[i].startsWith('--')) f[rest[i].slice(2)] = rest[++i];
  if (!action || !plateId) { console.error('usage: approve.mjs approve|sendback <plateId> [--note ...] [--by ...]'); process.exit(2); }
  console.log(JSON.stringify(await requestAction({ action, plateId, note: f.note, by: f.by, scope: f.scope })));
}
