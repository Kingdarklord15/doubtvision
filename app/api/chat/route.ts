/**
 * POST /api/chat — streamed tutor replies (plain text stream).
 * Context: lesson summary + current scene + level + last ~10 messages.
 * The reply may end with a ```checks block that the client verifies via /api/verify.
 */
import { z } from "zod";
import { parseBody } from "@/lib/api";
import { getConfig } from "@/lib/config";
import { getLlm } from "@/lib/llm";
import { CHAT_SYSTEM, chatContext } from "@/lib/prompts/chat";
import { rateLimit, tooMany } from "@/lib/ratelimit";
import { LevelSchema } from "@/lib/schema/lesson";
import { getStore } from "@/lib/storage";
import { lessonSummary, sceneSummary } from "@/lib/summary";

const MAX_HISTORY = 10;

const Body = z.object({
  lessonId: z.string().max(40).optional(),
  sessionId: z.string().max(60).default("anon"),
  /** Fallback when the server no longer has the lesson (e.g. in-memory store restarted). */
  lessonSummary: z.string().max(4000).optional(),
  sceneIndex: z.number().int().min(0).max(20).optional(),
  sceneText: z.string().max(2000).optional(),
  level: LevelSchema,
  language: z.enum(["en"]).default("en"),
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(4000) }))
    .min(1)
    .max(60),
});

export async function POST(req: Request) {
  const cfg = getConfig();
  const rl = rateLimit(req, "chat", cfg.rateLimit.chatPerHour);
  if (!rl.ok) return tooMany(rl.retryAfterSec);
  const body = await parseBody(req, Body);
  if (body instanceof Response) return body;

  const store = getStore();
  const lesson = body.lessonId ? await store.getLesson(body.lessonId).catch(() => null) : null;
  const summary = lesson
    ? lessonSummary(lesson)
    : (body.lessonSummary ?? "(lesson details unavailable)");
  const scene =
    lesson && body.sceneIndex !== undefined && lesson.scenes[body.sceneIndex]
      ? sceneSummary(lesson.scenes[body.sceneIndex], body.sceneIndex)
      : body.sceneText;

  // Keep only the last ~10 messages to save cost; the last one must be the student's.
  const history = body.messages
    .slice(-MAX_HISTORY)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }));
  while (history.length && history[0].role !== "user") history.shift();
  if (!history.length) return Response.json({ error: "No question" }, { status: 400 });

  const instructions = `${CHAT_SYSTEM}\n\n${chatContext({ level: body.level, language: body.language, lessonSummary: summary, currentScene: scene })}`;
  const llm = getLlm();
  const encoder = new TextEncoder();
  let full = "";

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const chunk of llm.stream({
          task: "chat",
          role: "chat",
          instructions,
          messages: history,
          maxTokens: cfg.maxTokens.chat,
          temperature: 0.3,
          signal: req.signal,
        })) {
          full += chunk;
          controller.enqueue(encoder.encode(chunk));
        }
      } catch (e) {
        console.error("[chat]", (e as Error).message);
        controller.enqueue(
          encoder.encode("\n\n_Sorry — I couldn't finish that answer. Please try again._"),
        );
      } finally {
        controller.close();
        if (body.lessonId) {
          const last = history[history.length - 1];
          store
            .saveChat([
              {
                lessonId: body.lessonId,
                sessionId: body.sessionId,
                role: "user",
                content: last.content,
              },
              {
                lessonId: body.lessonId,
                sessionId: body.sessionId,
                role: "assistant",
                content: full,
              },
            ])
            .catch((e) => console.error("saveChat failed", e));
        }
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
