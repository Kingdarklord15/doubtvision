/**
 * POST /api/clarify — classify a doubt as clear or ambiguous.
 * Body: { doubt, history?: string[] }  → ClarifyResult
 */
import { z } from "zod";
import { friendlyError, parseBody } from "@/lib/api";
import { getConfig } from "@/lib/config";
import { after } from "next/server";
import { getLlm, isDemoMode } from "@/lib/llm";
import { makePlan } from "@/lib/pipeline/plan";
import { LevelSchema } from "@/lib/schema/lesson";
import { getStore } from "@/lib/storage";
import { runClarify } from "@/lib/pipeline/clarify";
import { Timing, timedLlm } from "@/lib/pipeline/timing";
import { rateLimit, tooMany } from "@/lib/ratelimit";

const Body = z.object({
  doubt: z.string().trim().min(2).max(300),
  history: z.array(z.string().max(300)).max(10).default([]),
  level: LevelSchema.optional(),
  language: z.enum(["en"]).default("en"),
});

export async function POST(req: Request) {
  const cfg = getConfig();
  const rl = rateLimit(req, "clarify", cfg.rateLimit.clarifyPerHour);
  if (!rl.ok) return tooMany(rl.retryAfterSec);
  const body = await parseBody(req, Body);
  if (body instanceof Response) return body;

  const timing = new Timing();
  try {
    const llm = getLlm();
    const level = body.level;
    const out = await runClarify(body, {
      llm: timedLlm(llm, timing),
      maxTokens: cfg.maxTokens.clarify,
      store: getStore(),
      demo: isDemoMode(),
      // Plan the doubt as typed while clarify decides; /api/lesson picks it up if the doubt is clear.
      ...(level
        ? {
            speculatePlan: (signal: AbortSignal) =>
              makePlan({ doubt: body.doubt, meaning: body.doubt, level, language: body.language }, llm, cfg.maxTokens.plan, signal),
          }
        : {}),
    });
    timing.end();
    console.info(`${timing.line("clarify")} source=${out.source}`);
    // Keep this instance alive until the speculative plan settles (best effort).
    if (out.speculative) after(() => out.speculative!.then(() => undefined));
    return Response.json({ ...out.result, source: out.source });
  } catch (e) {
    return Response.json({ error: friendlyError(e) }, { status: 502 });
  }
}
