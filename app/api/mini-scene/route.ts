/**
 * POST /api/mini-scene — "Show again / visualize" from the chat.
 * Generates ONE scene and runs it through the same checkers + repair loop.
 */
import { z } from "zod";
import { friendlyError, parseBody } from "@/lib/api";
import { getConfig } from "@/lib/config";
import { generateValidated, getLlm } from "@/lib/llm";
import { verifyScene } from "@/lib/pipeline/verify";
import { MINI_SCENE_SYSTEM, miniScenePrompt } from "@/lib/prompts/miniScene";
import { rateLimit, tooMany } from "@/lib/ratelimit";
import { LevelSchema, SceneSchema, SubjectSchema } from "@/lib/schema/lesson";

const Body = z.object({
  level: LevelSchema,
  subject: SubjectSchema.default("math"),
  units: z.record(z.string(), z.string().max(30)).optional(),
  lessonTitle: z.string().max(200),
  lessonSummary: z.string().max(4000),
  scene: z.unknown().optional(),
  request: z.string().max(500).default("Show this again visually."),
});

export async function POST(req: Request) {
  const cfg = getConfig();
  const rl = rateLimit(req, "chat", cfg.rateLimit.chatPerHour);
  if (!rl.ok) return tooMany(rl.retryAfterSec);
  const body = await parseBody(req, Body);
  if (body instanceof Response) return body;

  const llm = getLlm();
  try {
    const draft = await generateValidated(
      llm,
      {
        task: "miniScene",
        role: "draft",
        instructions: MINI_SCENE_SYSTEM,
        prompt: miniScenePrompt({
          level: body.level,
          lessonSummary: body.lessonSummary,
          sceneContext: JSON.stringify(body.scene ?? {}).slice(0, 2500),
          request: body.request,
          units: body.units,
        }),
        maxTokens: cfg.maxTokens.repair,
        temperature: 0.4,
        demoInput: { scene: body.scene },
      },
      SceneSchema,
    );
    const scene = await verifyScene(
      {
        llm,
        level: body.level,
        meaning: body.lessonTitle,
        lessonTitle: body.lessonTitle,
        subject: body.subject,
        units: body.units,
        maxTokens: cfg.maxTokens,
      },
      { ...draft, id: `mini-${Date.now().toString(36)}` },
      null,
    );
    return Response.json({ scene });
  } catch (e) {
    return Response.json({ error: friendlyError(e) }, { status: 502 });
  }
}
