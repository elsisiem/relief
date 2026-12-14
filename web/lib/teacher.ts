import { timingSafeEqual } from "node:crypto";

/** True when `key` matches the TEACHER_KEY env var. Real (non-demo) plates need it to approve or send back. */
export function teacherKeyOk(key: unknown): boolean {
  const want = process.env.TEACHER_KEY || "";
  if (!want || typeof key !== "string" || key.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(key), Buffer.from(want));
}
