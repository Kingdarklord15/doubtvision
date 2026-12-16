import "server-only";
import type { z } from "zod";
import { StudentError } from "@/lib/errors";

/** Parses and validates a JSON body; returns a 400 Response on failure. */
export async function parseBody<S extends z.ZodTypeAny>(
  req: Request,
  schema: S,
): Promise<z.infer<S> | Response> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const r = schema.safeParse(body);
  if (!r.success) {
    return Response.json(
      { error: "Invalid request", details: r.error.issues.slice(0, 5) },
      { status: 400 },
    );
  }
  return r.data;
}

export function friendlyError(e: unknown): string {
  if (e instanceof StudentError) return e.message;
  const msg = (e as Error)?.message ?? String(e);
  console.error("[api]", msg);
  if (/api key|401|403|unauthori/i.test(msg))
    return "The AI service rejected our key. Please check the server configuration.";
  if (/high demand|overloaded|unavailable|503|529/i.test(msg))
    return "The AI model is overloaded right now. Please try again in a minute.";
  if (/time.?out|timed out/i.test(msg))
    return "The AI is taking too long to answer. Please try again in a minute.";
  if (/rate|429|quota/i.test(msg))
    return "The AI service is busy right now. Please try again in a minute.";
  if (/schema|JSON/i.test(msg))
    return "The AI wrote a lesson we couldn't read, even after a retry. Please try again.";
  return "Something went wrong while preparing your lesson. Please try again.";
}
