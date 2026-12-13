import "server-only";
import { put } from "@vercel/blob";

export const blobReady = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN);

const rid = () => Math.random().toString(36).slice(2, 8);

/** Queue a command for the factory worker: one JSON blob per command under relief/inbox/. */
export async function enqueue(kind: "intake" | "approve" | "sendback", payload: Record<string, unknown>) {
  const id = `${kind}-${Date.now()}-${rid()}`;
  const body = { id, kind, t: new Date().toISOString(), ...payload };
  const r = await put(`relief/inbox/${id}.json`, JSON.stringify(body, null, 2), {
    access: "public", addRandomSuffix: false, allowOverwrite: true, contentType: "application/json", cacheControlMaxAge: 60,
  });
  return { id, url: r.url };
}

/** Forward to the worker's HTTP endpoint when one is configured (see worker/WEB_API.md). */
export async function forward(path: string, payload: Record<string, unknown>) {
  const base = process.env.RELIEF_WORKER_URL;
  if (!base) return null;
  const r = await fetch(`${base.replace(/\/$/, "")}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(process.env.RELIEF_WORKER_TOKEN ? { authorization: `Bearer ${process.env.RELIEF_WORKER_TOKEN}` } : {}) },
    body: JSON.stringify(payload),
    cache: "no-store",
  });
  const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) throw new Error(typeof j.error === "string" ? j.error : `worker responded ${r.status}`);
  return j;
}
