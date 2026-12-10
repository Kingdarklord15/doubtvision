/**
 * Clarify: decide whether a doubt is clear or ambiguous, as cheaply as possible.
 * Shared by /api/clarify, the benchmark and the prewarm script.
 *
 *   1. Shortcut (no LLM): the doubt contains a math expression or names a known
 *      formula/law → clear (lib/pipeline/quick-clarify.ts).
 *   2. Cache (no LLM): the clarify model already judged this exact doubt clear
 *      (with no session context), and a fully checked lesson for it is cached.
 *   3. Clarify model (CLARIFY_MODEL, low effort, small token cap). Meanwhile a
 *      speculative lesson plan starts; it is aborted if the answer is "ambiguous".
 */
import { createHash } from "node:crypto";
import { lessonKey, normaliseTopic } from "@/lib/cache-key";
import { generateValidated, type LlmClient } from "@/lib/llm";
import { CLARIFY_SYSTEM, clarifyPrompt } from "@/lib/prompts/clarify";
import { ClarifyResultSchema, type ClarifyResult, type LessonPlan, type Level } from "@/lib/schema/lesson";
import type { Store } from "@/lib/storage";
import { isServableLesson } from "./cache";
import { quickClarify } from "./quick-clarify";
import { cancelSpeculativePlan, speculativeKey, startSpeculativePlan } from "./speculative";

export interface ClarifyInput {
  doubt: string;
  history: string[];
  /** Needed for the cache shortcut and the speculative plan (optional for older callers). */
  level?: Level;
  language?: string;
}

export interface ClarifyDeps {
  llm: LlmClient;
  maxTokens: number;
  store?: Store;
  demo?: boolean;
  /** Starts the lesson plan for the doubt as typed, while clarify runs. */
  speculatePlan?: (signal: AbortSignal) => Promise<LessonPlan>;
}

export type ClarifySource = "shortcut" | "cache" | "llm";

export interface ClarifyOutcome {
  result: ClarifyResult;
  source: ClarifySource;
  /** The speculative plan, if one was started and kept (lets the route keep it alive). */
  speculative?: Promise<LessonPlan | null>;
}

export function aliasKey(doubt: string, language: string): string {
  return createHash("sha256").update(`${normaliseTopic(doubt)}|${language}`).digest("hex").slice(0, 16);
}

export async function runClarify(input: ClarifyInput, deps: ClarifyDeps): Promise<ClarifyOutcome> {
  const language = input.language ?? "en";

  // 1. Obvious by inspection.
  const quick = quickClarify(input.doubt);
  if (quick) return { result: quick, source: "shortcut" };

  // 2. Seen before as clear, and its lesson is ready in the cache.
  if (deps.store?.getAlias && input.level) {
    const alias = await deps.store.getAlias(aliasKey(input.doubt, language)).catch(() => null);
    if (alias) {
      const result: ClarifyResult = { status: "clear", options: [], ...alias };
      const lesson = await deps.store.getLesson(lessonKey(topicKeyFor(result), input.level, language)).catch(() => null);
      if (isServableLesson(lesson, !!deps.demo)) return { result, source: "cache" };
    }
  }

  // 3. Ask the clarify model; plan speculatively in the meantime.
  const specKey = input.level ? speculativeKey(input.doubt, input.level, language) : null;
  const speculative = specKey && deps.speculatePlan ? startSpeculativePlan(specKey, deps.speculatePlan) : undefined;
  let result: ClarifyResult;
  try {
    result = await generateValidated(
      deps.llm,
      {
        task: "clarify",
        role: "clarify",
        effort: "low",
        instructions: CLARIFY_SYSTEM,
        prompt: clarifyPrompt(input.doubt, input.history),
        maxTokens: deps.maxTokens,
        temperature: 0,
        demoInput: { doubt: input.doubt, history: input.history },
        trace: { stage: "clarify" },
      },
      ClarifyResultSchema,
    );
  } catch (e) {
    if (specKey) cancelSpeculativePlan(specKey);
    throw e;
  }
  // Guard: an "ambiguous" answer without options is treated as clear.
  if (result.status === "ambiguous" && result.options.length < 2) result = { ...result, status: "clear", options: [] };

  if (result.status === "ambiguous") {
    if (specKey) cancelSpeculativePlan(specKey);
    return { result, source: "llm" };
  }
  // Remember context-free "clear" verdicts so the next identical doubt can skip this call.
  if (!input.history.length && deps.store?.saveAlias) {
    const { mostLikely, canonicalTopic, subject } = result;
    await deps.store.saveAlias(aliasKey(input.doubt, language), { mostLikely, canonicalTopic, subject }).catch(() => {});
  }
  return { result, source: "llm", ...(speculative ? { speculative } : {}) };
}

/** The topic key the home page builds from a clear clarify result (kept here so every caller agrees). */
export function topicKeyFor(r: Pick<ClarifyResult, "canonicalTopic" | "mostLikely">): string {
  return `${r.canonicalTopic} :: ${r.mostLikely}`;
}
