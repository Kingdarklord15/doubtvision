/**
 * POST /api/verify — run the local math checkers on equations from a chat reply.
 * Body: { items: MathItem[], subject, units? } → { results: StepResult[] }
 * No LLM call, so it is cheap; still rate-limited with the chat bucket.
 */
import { z } from "zod";
import { parseBody } from "@/lib/api";
import { checkMathItem } from "@/lib/checkers";
import { getConfig } from "@/lib/config";
import { rateLimit, tooMany } from "@/lib/ratelimit";
import { MathItemSchema, SubjectSchema } from "@/lib/schema/lesson";

const Body = z.object({
  items: z.array(MathItemSchema).max(8),
  subject: SubjectSchema.default("math"),
  units: z.record(z.string(), z.string().max(30)).optional(),
});

export async function POST(req: Request) {
  const rl = rateLimit(req, "verify", getConfig().rateLimit.chatPerHour * 2);
  if (!rl.ok) return tooMany(rl.retryAfterSec);
  const body = await parseBody(req, Body);
  if (body instanceof Response) return body;
  const results = body.items.map((item) =>
    checkMathItem(item, { subject: body.subject, units: body.units }),
  );
  return Response.json({ results });
}
