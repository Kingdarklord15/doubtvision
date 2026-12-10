/**
 * POST /api/lesson — generate (or fetch from cache) a verified lesson.
 * Body: { doubt, meaning, topicKey?, level, language? }
 * Response: NDJSON stream of LessonEvent (see lib/schema/events.ts).
 */
import { after } from "next/server";
import { z } from "zod";
import { friendlyError, parseBody } from "@/lib/api";
import { getConfig } from "@/lib/config";
import { getLlm, isDemoMode } from "@/lib/llm";
import { generateLesson } from "@/lib/pipeline/lesson";
import { rateLimit, tooMany } from "@/lib/ratelimit";
import type { LessonEvent } from "@/lib/schema/events";
import { LevelSchema } from "@/lib/schema/lesson";
import { getStore } from "@/lib/storage";
import { lessonKey } from "@/lib/cache-key";
import { isServableLesson } from "@/lib/pipeline/cache";
import { takeSpeculativePlan, speculativeKey } from "@/lib/pipeline/speculative";
import { Timing } from "@/lib/pipeline/timing";
import { ttsEnabled, warmSceneAudio } from "@/lib/tts";

export const maxDuration = 120; // seconds (Vercel function limit for this route)

const Body = z.object({
  doubt: z.string().trim().min(2).max(300),
  meaning: z.string().trim().min(2).max(200),
  topicKey: z.string().trim().max(200).optional(),
  level: LevelSchema,
  language: z.enum(["en"]).default("en"),
});

export async function POST(req: Request) {
  const timing = new Timing();
  const cfg = getConfig();
  const body = await parseBody(req, Body);
  if (body instanceof Response) return body;

  const store = getStore();

  // Rate-limit real generations only: a fully checked cached lesson is free.
  const id = lessonKey(body.topicKey || body.meaning, body.level, body.language);
  const cached = await store.getLesson(id).catch(() => null);
  const cacheHit = isServableLesson(cached, isDemoMode());
  if (!cacheHit) {
    const rl = rateLimit(req, "lesson", cfg.rateLimit.lessonPerHour);
    if (!rl.ok) return tooMany(rl.retryAfterSec);
  }

  const encoder = new TextEncoder();
  const tts = ttsEnabled();
  const ttsJobs: Promise<void>[] = [];
  // Let clip generation finish after the lesson stream closes (best effort).
  if (tts) after(() => Promise.all(ttsJobs).then(() => undefined));

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (e: LessonEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      try {
        await generateLesson(
          { ...body, topicKey: body.topicKey || body.meaning },
          {
            llm: getLlm(),
            store,
            demo: isDemoMode(),
            maxTokens: cfg.maxTokens,
            timing,
            // Start each scene's natural-voice clip as soon as the scene is final (scene 1 first).
            onSceneReady: tts
              ? (scene, index) => void ttsJobs.push(warmSceneAudio(scene.narration, body.language, index, { timing }))
              : undefined,
            // Plan started speculatively by /api/clarify for this doubt (same instance only).
            plan: cacheHit ? null : takeSpeculativePlan(speculativeKey(body.doubt, body.level, body.language)),
          },
          emit,
        );
      } catch (e) {
        emit({ type: "error", message: friendlyError(e) });
      } finally {
        timing.end();
        console.info(timing.line(`lesson ${id}`));
        if (process.env.NODE_ENV !== "production") {
          try {
            emit({ type: "timings", summary: timing.summary(), spans: timing.spans });
          } catch {
            /* client went away */
          }
        }
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}
