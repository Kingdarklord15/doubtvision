/**
 * Strict-JSON generation: call the model, parse, validate with Zod, and on
 * failure retry ONCE with the validation errors appended.
 */
import type { z } from "zod";
import type { LlmClient, LlmRequest } from "./types";

export class LlmJsonError extends Error {
  constructor(
    message: string,
    public readonly raw: string,
  ) {
    super(message);
    this.name = "LlmJsonError";
  }
}

/** Pulls the JSON object out of a reply that may include fences or stray text. */
export function extractJson(text: string): unknown {
  let t = text.trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  const start = t.indexOf("{");
  const end = t.lastIndexOf("}");
  if (start === -1 || end <= start) throw new Error("No JSON object found in model output");
  return JSON.parse(t.slice(start, end + 1));
}

export function formatZodError(err: z.ZodError): string {
  return err.issues
    .slice(0, 12)
    .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
    .join("\n");
}

export async function generateValidated<S extends z.ZodTypeAny>(
  llm: LlmClient,
  req: LlmRequest,
  schema: S,
): Promise<z.infer<S>> {
  let raw = await llm.generate(req);
  let problem = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt === 1) {
      raw = await llm.generate({
        ...req,
        prompt:
          `${req.prompt ?? ""}\n\nYour previous reply was rejected:\n${problem}\n\n` +
          `Previous reply (truncated):\n${raw.slice(0, 3000)}\n\nReturn the corrected JSON only.`,
        demoInput: { ...(req.demoInput as object), retry: true },
      });
    }
    let parsed: unknown;
    try {
      parsed = extractJson(raw);
    } catch (e) {
      problem = `Invalid JSON: ${(e as Error).message}`;
      continue;
    }
    const result = schema.safeParse(parsed);
    if (result.success) return result.data;
    problem = `Schema validation failed:\n${formatZodError(result.error)}`;
  }
  throw new LlmJsonError(problem, raw);
}
