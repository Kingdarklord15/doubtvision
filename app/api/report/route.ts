/** POST /api/report — "Report a mistake" on a scene or chat answer, saved with the lesson ID. */
import { z } from "zod";
import { parseBody } from "@/lib/api";
import { rateLimit, tooMany } from "@/lib/ratelimit";
import { getStore } from "@/lib/storage";

const Body = z.object({
  lessonId: z.string().min(1).max(40),
  kind: z.enum(["scene", "chat"]),
  sceneId: z.string().max(60).optional(),
  messageId: z.string().max(60).optional(),
  note: z.string().trim().max(1000).default(""),
  context: z.unknown().optional(),
});

export async function POST(req: Request) {
  const rl = rateLimit(req, "report", 30);
  if (!rl.ok) return tooMany(rl.retryAfterSec);
  const body = await parseBody(req, Body);
  if (body instanceof Response) return body;
  const ctxStr = JSON.stringify(body.context ?? null);
  const context = ctxStr.length <= 8000 ? body.context : { truncated: ctxStr.slice(0, 8000) };
  try {
    await getStore().saveReport({ ...body, context });
    return Response.json({ ok: true });
  } catch (e) {
    console.error("[report]", e);
    return Response.json(
      { error: "Couldn't save your report. Please try again." },
      { status: 500 },
    );
  }
}
