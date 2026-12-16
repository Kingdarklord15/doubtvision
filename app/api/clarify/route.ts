/**
 * POST /api/clarify — classify a doubt as clear or ambiguous.
 * Body: { doubt, history?: string[] }  → ClarifyResult
 */
import { z } from "zod";
import { friendlyError, parseBody } from "@/lib/api";
import { getConfig } from "@/lib/config";
import { generateValidated, getLlm } from "@/lib/llm";
import { quickClarify } from "@/lib/pipeline/quick-clarify";
import { CLARIFY_SYSTEM, clarifyPrompt } from "@/lib/prompts/clarify";
import { rateLimit, tooMany } from "@/lib/ratelimit";
import { ClarifyResultSchema, type ClarifyResult } from "@/lib/schema/lesson";

/** The same doubt asked again gets the same answer at once, with no AI call. Oldest entries are dropped first. */
const remembered = new Map<string, ClarifyResult>();
const MAX_REMEMBERED = 500;

const Body = z.object({
  doubt: z.string().trim().min(2).max(300),
  history: z.array(z.string().max(300)).max(10).default([]),
});

export async function POST(req: Request) {
  const cfg = getConfig();
  const body = await parseBody(req, Body);
  if (body instanceof Response) return body;

  const obvious = quickClarify(body.doubt);
  if (obvious) return Response.json(obvious);

  const same = (d: string) =>
    d
      .toLowerCase()
      .replace(/\s+/g, " ")
      .replace(/[?.! ]+$/, "");
  const doubt = same(body.doubt);
  const history = body.history.filter((h) => same(h) !== doubt).slice(-5);
  const keyFor = (context: string[]) => JSON.stringify([cfg.provider, doubt, context]);
  // A doubt that was clear on its own stays clear, whatever was asked before it.
  const alone = remembered.get(keyFor([]));
  const known = alone?.status === "clear" ? alone : remembered.get(keyFor(history));
  if (known) return Response.json(known);

  const rl = rateLimit(req, "clarify", cfg.rateLimit.clarifyPerHour);
  if (!rl.ok) return tooMany(rl.retryAfterSec);

  try {
    let result = await generateValidated(
      getLlm(),
      {
        task: "clarify",
        role: "draft",
        instructions: CLARIFY_SYSTEM,
        prompt: clarifyPrompt(body.doubt, history),
        maxTokens: cfg.maxTokens.clarify,
        temperature: 0,
        demoInput: { doubt: body.doubt, history },
      },
      ClarifyResultSchema,
    );
    // Guard: an "ambiguous" answer without options is treated as clear.
    if (result.status === "ambiguous" && result.options.length < 2) {
      result = { ...result, status: "clear", options: [] };
    }
    if (remembered.size >= MAX_REMEMBERED)
      remembered.delete(remembered.keys().next().value as string);
    remembered.set(keyFor(history), result);
    return Response.json(result);
  } catch (e) {
    return Response.json({ error: friendlyError(e) }, { status: 502 });
  }
}
