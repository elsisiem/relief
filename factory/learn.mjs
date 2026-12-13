#!/usr/bin/env node
// Turn a teacher (TVI) send-back note into a learned tactile rule.
//   node factory/learn.mjs --note "Braille labels must sit above the bars, not inside" --plate <plateId> [--by "TVI"] [--rules runs/rules.json]
// Appends "- **L<n>** <rule> (learned <date> from plate <id>, by <who>)" to .factory/skills/tactile-rules/SKILL.md
// (so every later tracer run loads it) and mirrors it into a Blob-independent local rules.json.
// Dedupe: a note whose normalised text matches (or nearly matches) an existing learned rule is not added again;
// the existing rule gets the new plate id in its `plates` list instead.
// Prints the resulting rule JSON. Importable: import { learnRule } from './factory/learn.mjs'

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const SKILL = path.join(REPO, '.factory', 'skills', 'tactile-rules', 'SKILL.md');
const DEFAULT_RULES = path.join(REPO, 'factory', 'rules.json');

const norm = (s) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
function similar(a, b) {
  const A = new Set(norm(a).split(' ').filter((w) => w.length > 2));
  const B = new Set(norm(b).split(' ').filter((w) => w.length > 2));
  if (!A.size || !B.size) return norm(a) === norm(b);
  let inter = 0; for (const w of A) if (B.has(w)) inter++;
  return inter / Math.min(A.size, B.size) >= 0.8;
}

// A teacher writes "the labels are too close to the bars"; the rule is phrased as an instruction for the tracer.
function toRule(note) {
  let t = note.trim().replace(/\s+/g, ' ').replace(/^["']|["']$/g, '');
  if (!/[.!?]$/.test(t)) t += '.';
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function learnRule({ note, plate, by = 'TVI', rulesFile = DEFAULT_RULES, date = new Date() }) {
  if (!note || !note.trim()) throw new Error('empty note');
  let rules = [];
  try { rules = JSON.parse(fs.readFileSync(rulesFile, 'utf8')); } catch {}
  if (!Array.isArray(rules)) rules = rules.rules || [];
  const text = toRule(note);
  const dup = rules.find((r) => similar(r.text, text));
  if (dup) {
    if (plate && !dup.plates.includes(plate)) dup.plates.push(plate);
    dup.seen = (dup.seen || 1) + 1;
    fs.mkdirSync(path.dirname(rulesFile), { recursive: true });
    fs.writeFileSync(rulesFile, JSON.stringify(rules, null, 2));
    return { ...dup, duplicate: true };
  }
  const id = `L${rules.length + 1}`;
  const day = date.toISOString().slice(0, 10);
  const rule = { id, text, note, plates: plate ? [plate] : [], by, learned: date.toISOString(), seen: 1 };
  rules.push(rule);
  fs.mkdirSync(path.dirname(rulesFile), { recursive: true });
  fs.writeFileSync(rulesFile, JSON.stringify(rules, null, 2));
  const line = `- **${id}** ${text} _(learned ${day} from plate ${plate || 'n/a'}, by ${by}; teacher's words: "${note.trim().replace(/"/g, "'")}")_\n`;
  let md = fs.readFileSync(SKILL, 'utf8');
  if (!md.endsWith('\n')) md += '\n';
  fs.writeFileSync(SKILL, md + line);
  return { ...rule, duplicate: false };
}

export function listRules(rulesFile = DEFAULT_RULES) {
  try { return JSON.parse(fs.readFileSync(rulesFile, 'utf8')); } catch { return []; }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), f = {};
  for (let i = 0; i < a.length; i += 2) f[a[i].replace(/^--/, '')] = a[i + 1];
  if (!f.note) { console.error('usage: learn.mjs --note "<teacher note>" --plate <plateId> [--by name] [--rules rules.json]'); process.exit(2); }
  console.log(JSON.stringify(learnRule({ note: f.note, plate: f.plate, by: f.by, rulesFile: f.rules ? path.resolve(f.rules) : DEFAULT_RULES }), null, 2));
}
