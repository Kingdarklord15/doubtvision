/**
 * POST /api/clarify — classify a doubt as clear or ambiguous.
 * Body: { doubt, history?: string[] }  → ClarifyResult
 */
import { z } from "zod";
import { friendlyError, parseBody } from "@/lib/api";
import { getConfig } from "@/lib/config";
import { generateValidated, getLlm } from "@/lib/llm";
import { CLARIFY_SYSTEM, clarifyPrompt } from "@/lib/prompts/clarify";
import { rateLimit, tooMany } from "@/lib/ratelimit";
import { ClarifyResultSchema } from "@/lib/schema/lesson";

const Body = z.object({
  doubt: z.string().trim().min(2).max(300),
  history: z.array(z.string().max(300)).max(10).default([]),
});

export async function POST(req: Request) {
  const cfg = getConfig();
  const rl = rateLimit(req, "clarify", cfg.rateLimit.clarifyPerHour);
  if (!rl.ok) return tooMany(rl.retryAfterSec);
  const body = await parseBody(req, Body);
  if (body instanceof Response) return body;

  try {
    const result = await generateValidated(
      getLlm(),
      {
        task: "clarify",
        role: "draft",
        instructions: CLARIFY_SYSTEM,
        prompt: clarifyPrompt(body.doubt, body.history),
        maxTokens: cfg.maxTokens.clarify,
        temperature: 0,
        demoInput: { doubt: body.doubt, history: body.history },
      },
      ClarifyResultSchema,
    );
    // Guard: an "ambiguous" answer without options is treated as clear.
    if (result.status === "ambiguous" && result.options.length < 2) {
      return Response.json({ ...result, status: "clear", options: [] });
    }
    return Response.json(result);
  } catch (e) {
    return Response.json({ error: friendlyError(e) }, { status: 502 });
  }
}
