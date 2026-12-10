/**
 * POST /api/clarify — classify a doubt as clear or ambiguous.
 * Body: { doubt, history?: string[] }  → ClarifyResult
 */
import { z } from "zod";
import { friendlyError, parseBody } from "@/lib/api";
import { getConfig } from "@/lib/config";
import { getLlm } from "@/lib/llm";
import { runClarify } from "@/lib/pipeline/clarify";
import { Timing, timedLlm } from "@/lib/pipeline/timing";
import { rateLimit, tooMany } from "@/lib/ratelimit";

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

  const timing = new Timing();
  try {
    const result = await runClarify(body, { llm: timedLlm(getLlm(), timing), maxTokens: cfg.maxTokens.clarify });
    timing.end();
    console.info(timing.line("clarify"));
    return Response.json(result);
  } catch (e) {
    return Response.json({ error: friendlyError(e) }, { status: 502 });
  }
}
