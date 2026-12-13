#!/usr/bin/env node
// node worker/intake.mjs <worksheetDir | fig1.png fig2.png ...> [--title "..."] [--ws <id>]
// Creates relief/worksheets/<wsId>.json + relief/plates/<plateId>/{plate.json,original.png} in Blob and the Board plan:
// per figure triage -> trace -> braille -> build -> inspect -> approve -> publish (with --needs), as named roles.
import fs from 'node:fs';
import path from 'node:path';
import { createTasksInChunks } from '@vercel/board';
import { as, putFile, putJson, savePlate, flushSaves, event, log, RUNS, plateUrl, traceUrl, CHANNEL_ROOT } from './lib.mjs';

export async function intake(inputs, { title, wsId, by = 'intake' } = {}) {
  let figs = [], wsDir = null, wsPng = null;
  for (const a of inputs) {
    if (fs.statSync(a).isDirectory()) {
      wsDir = a;
      for (const f of fs.readdirSync(a).sort()) {
        if (/^fig.*\.(png|jpe?g)$/i.test(f)) figs.push(path.join(a, f));
        if (/^worksheet\.png$/i.test(f)) wsPng = path.join(a, f);
      }
    } else figs.push(a);
  }
  if (!figs.length) throw new Error('no figures (expected fig*.png)');
  const stamp = Date.now().toString(36).slice(-5);
  wsId ||= `${(wsDir ? path.basename(path.resolve(wsDir)) : 'upload').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${stamp}`;
  title ||= wsDir ? `Worksheet ${path.basename(path.resolve(wsDir))}` : 'Uploaded worksheet';
  const channel = `${CHANNEL_ROOT}${wsId}`;
  const created = new Date().toISOString();
  const I = as('intake');

  // A root post that announces the worksheet in its channel.
  const root = await I.post(channel, { text: `**Worksheet received:** ${title} - ${figs.length} figure(s). Intake is planning one task chain per figure: triage -> trace -> braille -> build -> inspect -> approve (TVI) -> publish.`, labels: { kind: 'worksheet', ws: wsId } });
  const ws = { id: wsId, title, created, figures: [], board: { channel, root: root.id } };
  if (wsPng) ws.worksheet_png_url = await putFile(`relief/worksheets/${wsId}.png`, fs.readFileSync(wsPng), 'image/png');

  for (const [i, fig] of figs.entries()) {
    const stem = path.basename(fig).replace(/\.[^.]+$/, '');
    const plateId = `${stem.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${stamp}`;
    const human = stem.replace(/^fig\d+_?/i, '').replace(/_/g, ' ') || stem;
    const original_url = await putFile(`relief/plates/${plateId}/original.png`, fs.readFileSync(fig), 'image/png');
    const dir = path.join(RUNS, plateId); fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(fig, path.join(dir, 'original.png'));
    const L = (step, extra = {}) => ({ step, plate: plateId, ws: wsId, ...extra });
    const tag = `${human} (fig ${i + 1}, ${plateId})`;
    const plan = [
      { key: 'triage', text: `triage ${tag}: MAKE a tactile plate, DESCRIBE in words, or ASK the teacher? Original: ${original_url}`, labels: L('triage') },
      { key: 'trace', text: `trace ${tag}: write figure.py (Plate DSL) from the original.`, labels: L('trace', { v: '1' }), needs: [{ key: 'triage' }] },
      { key: 'braille', text: `braille ${tag}: transcribe title + labels to UEB and build the Braille key.`, labels: L('braille'), needs: [{ key: 'trace' }] },
      { key: 'build', text: `build ${tag}: run relief.build in a Vercel Sandbox -> swell-paper PDF + STL + previews.`, labels: L('build', { v: '1' }), needs: [{ key: 'trace' }, { key: 'braille' }] },
      { key: 'inspect', text: `inspect ${tag}: relief.inspect (Braille read-back, ADA 703.3 dot geometry, 3.2 mm separation, fingertip count, fidelity) + independent evidence-check droid.`, labels: L('inspect'), needs: [{ key: 'build' }] },
      { key: 'approve', text: `approve ${tag}: teacher of the visually impaired reviews the plate and evidence. ${plateUrl(plateId)}`, labels: L('approve'), needs: [{ key: 'inspect' }] },
      { key: 'publish', text: `publish ${tag}: publish the approved plate to the library.`, labels: L('publish'), needs: [{ key: 'approve' }] },
    ];
    const msgs = await createTasksInChunks(I, channel, plan, { id: `relief-${plateId}` });
    const tasks = Object.fromEntries(plan.map((t, k) => [t.key, msgs[k].id]));
    const p = {
      id: plateId, wsId, title: human, kind: null, state: 'queued', created, original_url, versions: [], events: [], loops: 0,
      board: { plan: `relief-${plateId}`, channel, tasks, history: [] }, trace_url: traceUrl(plateId),
    };
    event(p, { actor: by, type: 'intake', text: `Worksheet "${title}" figure ${i + 1} received`, task: root.id });
    for (const t of plan) event(p, { actor: 'intake', type: 'task_created', text: `Board task created: ${t.key}${t.needs ? ' (needs ' + t.needs.map((n) => n.key).join(', ') + ')' : ''}`, task: tasks[t.key], data: { step: t.key, role: t.key } });
    await savePlate(p);
    ws.figures.push(plateId);
    log(`plate ${plateId}: ${Object.keys(tasks).length} tasks`);
  }
  await I.reply(root.id, `Planned ${ws.figures.length} plate(s): ${ws.figures.map((id) => traceUrl(id)).join(' , ')}`);
  ws.url = await putJson(`relief/worksheets/${wsId}.json`, ws);
  await flushSaves();
  return ws;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2); const pos = []; const f = {};
  for (let i = 0; i < args.length; i++) if (args[i].startsWith('--')) f[args[i].slice(2)] = args[++i]; else pos.push(args[i]);
  if (!pos.length) { console.error('usage: intake.mjs <worksheetDir|figures...> [--title T] [--ws ID]'); process.exit(2); }
  const ws = await intake(pos, { title: f.title, wsId: f.ws });
  console.log(JSON.stringify({ wsId: ws.id, channel: ws.board.channel, plates: ws.figures }, null, 2));
}
