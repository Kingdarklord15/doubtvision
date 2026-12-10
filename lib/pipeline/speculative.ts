/**
 * Speculative plan: while the clarify model is deciding, start the lesson plan
 * for the doubt as typed. If clarify says "clear", /api/lesson picks the plan up
 * (no second plan call); if "ambiguous", the plan is aborted (AbortController).
 *
 * In-process only. On serverless, /api/lesson can land on another instance; then
 * it simply misses and plans again (correct, just not faster). Entries expire
 * after 60 s.
 */
import { createHash } from "node:crypto";
import { normaliseTopic } from "@/lib/cache-key";
import type { LessonPlan } from "@/lib/schema/lesson";

interface Entry {
  promise: Promise<LessonPlan | null>;
  controller: AbortController;
  at: number;
}

const TTL_MS = 60_000;
const g = globalThis as unknown as { __dvSpec?: Map<string, Entry> };
const pending = (g.__dvSpec ??= new Map<string, Entry>());

function sweep() {
  const now = Date.now();
  for (const [k, e] of pending) {
    if (now - e.at > TTL_MS) {
      e.controller.abort();
      pending.delete(k);
    }
  }
}

export function speculativeKey(doubt: string, level: string, language: string): string {
  return createHash("sha256").update(`${normaliseTopic(doubt)}|${level}|${language}`).digest("hex").slice(0, 16);
}

/** Starts (once) a plan for this key. Returns the promise; failures resolve to null. */
export function startSpeculativePlan(key: string, start: (signal: AbortSignal) => Promise<LessonPlan>): Promise<LessonPlan | null> {
  sweep();
  const existing = pending.get(key);
  if (existing) return existing.promise;
  const controller = new AbortController();
  const promise = start(controller.signal).catch(() => null);
  pending.set(key, { promise, controller, at: Date.now() });
  return promise;
}

/** Hands the plan to the lesson (and forgets it). null if none is pending. */
export function takeSpeculativePlan(key: string): Promise<LessonPlan | null> | null {
  sweep();
  const e = pending.get(key);
  if (!e || e.controller.signal.aborted) return null;
  pending.delete(key);
  return e.promise;
}

export function cancelSpeculativePlan(key: string): boolean {
  const e = pending.get(key);
  if (!e) return false;
  e.controller.abort();
  pending.delete(key);
  return true;
}

export function hasSpeculativePlan(key: string): boolean {
  return pending.has(key);
}
