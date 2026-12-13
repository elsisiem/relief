// Load ~/sleigh/.env and web/.env.local (OIDC for Sandbox) without printing values.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
export const WORKER_DIR = path.dirname(fileURLToPath(import.meta.url));
export const APP_DIR = path.resolve(WORKER_DIR, '..');
function load(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}
load(path.join(os.homedir(), 'sleigh/.env'));
// web/.env.local holds the project's VERCEL_OIDC_TOKEN. Keep it OUT of process.env: the Board SDK would pick it up
// and act as the project (which cannot create boards). The Sandbox gets it explicitly via sandboxCreds().
const saved = process.env.VERCEL_OIDC_TOKEN;
load(path.join(APP_DIR, 'web/.env.local'));
process.env.RELIEF_SANDBOX_OIDC = process.env.VERCEL_OIDC_TOKEN || '';
if (saved === undefined) delete process.env.VERCEL_OIDC_TOKEN;
export function sandboxCreds() {
  const pj = JSON.parse(fs.readFileSync(path.join(APP_DIR, 'web/.vercel/project.json'), 'utf8'));
  return { token: process.env.RELIEF_SANDBOX_OIDC, teamId: pj.orgId, projectId: pj.projectId };
}
export const TEAM = process.env.VERCEL_TEAM_SLUG;
