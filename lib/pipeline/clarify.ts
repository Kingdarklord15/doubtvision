/**
 * Clarify: decide whether a doubt is clear or ambiguous.
 * Shared by /api/clarify, the benchmark and the prewarm script.
 */
import { generateValidated, type LlmClient } from "@/lib/llm";
import { CLARIFY_SYSTEM, clarifyPrompt } from "@/lib/prompts/clarify";
import { ClarifyResultSchema, type ClarifyResult } from "@/lib/schema/lesson";

export interface ClarifyInput {
  doubt: string;
  history: string[];
}

export interface ClarifyDeps {
  llm: LlmClient;
  maxTokens: number;
}

export async function runClarify(input: ClarifyInput, deps: ClarifyDeps): Promise<ClarifyResult> {
  const result = await generateValidated(
    deps.llm,
    {
      task: "clarify",
      role: "draft",
      instructions: CLARIFY_SYSTEM,
      prompt: clarifyPrompt(input.doubt, input.history),
      maxTokens: deps.maxTokens,
      temperature: 0,
      demoInput: { doubt: input.doubt, history: input.history },
      trace: { stage: "clarify" },
    },
    ClarifyResultSchema,
  );
  // Guard: an "ambiguous" answer without options is treated as clear.
  if (result.status === "ambiguous" && result.options.length < 2) return { ...result, status: "clear", options: [] };
  return result;
}

/** The topic key the home page builds from a clear clarify result (kept here so every caller agrees). */
export function topicKeyFor(r: Pick<ClarifyResult, "canonicalTopic" | "mostLikely">): string {
  return `${r.canonicalTopic} :: ${r.mostLikely}`;
}
