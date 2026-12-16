/**
 * POST /api/lesson — generate (or fetch from cache) a verified lesson.
 * Body: { doubt, meaning, topicKey?, level, language? }
 * Response: NDJSON stream of LessonEvent (see lib/schema/events.ts).
 */
import { z } from "zod";
import { friendlyError, parseBody } from "@/lib/api";
import { getConfig } from "@/lib/config";
import { getLlm, isDemoMode } from "@/lib/llm";
import { generateLesson, isReusable } from "@/lib/pipeline/lesson";
import { isRunning, watchRun } from "@/lib/pipeline/shared-run";
import { rateLimit, tooMany } from "@/lib/ratelimit";
import type { LessonEvent } from "@/lib/schema/events";
import { LevelSchema } from "@/lib/schema/lesson";
import { getStore } from "@/lib/storage";
import { lessonKey } from "@/lib/cache-key";

export const maxDuration = 120; // seconds (Vercel function limit for this route)

const Body = z.object({
  doubt: z.string().trim().min(2).max(300),
  meaning: z.string().trim().min(2).max(200),
  topicKey: z.string().trim().max(200).optional(),
  level: LevelSchema,
  language: z.enum(["en"]).default("en"),
});

export async function POST(req: Request) {
  const cfg = getConfig();
  const body = await parseBody(req, Body);
  if (body instanceof Response) return body;

  const store = getStore();

  // Rate-limit real generations only: a saved lesson, or one already being made, is free.
  const id = lessonKey(body.topicKey || body.meaning, body.level, body.language);
  const saved = await store.getLesson(id).catch(() => null);
  if (!isReusable(saved, isDemoMode()) && !isRunning(id)) {
    const rl = rateLimit(req, "lesson", cfg.rateLimit.lessonPerHour);
    if (!rl.ok) return tooMany(rl.retryAfterSec);
  }

  const encoder = new TextEncoder();
  const generate = (emit: (e: LessonEvent) => void) =>
    generateLesson(
      { ...body, topicKey: body.topicKey || body.meaning },
      { llm: getLlm(), store, saved, demo: isDemoMode(), maxTokens: cfg.maxTokens },
      emit,
    ).catch((e) => emit({ type: "error", message: friendlyError(e) }));

  let watching = true;
  let leave = () => {};
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const run = watchRun(id, generate, (e) => {
        if (watching) controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      });
      leave = run.leave;
      await run.finished;
      if (watching) controller.close();
    },
    cancel() {
      // The student closed the page: stop writing to them, but let the lesson finish.
      watching = false;
      leave();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}
