/**
 * Real LLM client built on the Vercel AI SDK. The provider and models come
 * from env vars (see lib/config.ts), so switching providers needs no code change.
 */
import "server-only";
import { generateText, streamText, type LanguageModel, type LanguageModelUsage } from "ai";
import { createOpenAI } from "@ai-sdk/openai";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { getConfig, type ProviderName } from "@/lib/config";
import { callTimeoutMs, isOverloadError, withTimeout } from "./resilience";
import type { LlmClient, LlmRequest, LlmRole } from "./types";

function makeModel(provider: Exclude<ProviderName, "demo">, modelId: string): LanguageModel {
  switch (provider) {
    case "openai":
      return createOpenAI({ apiKey: process.env.OPENAI_API_KEY })(modelId);
    case "anthropic":
      return createAnthropic({ apiKey: process.env.ANTHROPIC_API_KEY })(modelId);
    case "google":
      return createGoogleGenerativeAI({ apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY })(modelId);
  }
}

export function createProviderClient(provider: Exclude<ProviderName, "demo">): LlmClient {
  const cfg = getConfig();
  const fallbackFor = (role: LlmRole): string | null => {
    const f = cfg.models.fallback;
    // The reviewer never falls back to a weaker model: if it can't run, scenes are shown "⚠ unverified".
    if (!f || role === "review" || f === cfg.models[role]) return null;
    return f;
  };

  /**
   * Prompt caching. All *_SYSTEM prompts are static and come first (see
   * lib/prompts/shared.ts), so the cacheable prefix is the system text:
   * - Anthropic: explicit cache_control breakpoint on the system message.
   * - OpenAI: automatic prefix caching; promptCacheKey groups requests that
   *   share a system prompt so they land on the same cache.
   * - Gemini: implicit caching of the stable prefix; nothing to send.
   * Prefixes below the provider's minimum (~1024 tokens) are simply not cached.
   */
  const instructionsFor = (req: LlmRequest) =>
    provider === "anthropic"
      ? { role: "system" as const, content: req.instructions, providerOptions: { anthropic: { cacheControl: { type: "ephemeral" as const } } } }
      : req.instructions;

  const providerOptions = (req: LlmRequest) => {
    switch (provider) {
      case "google":
        // Gemini "thinks" before answering by default, which made lessons very slow.
        // Low thinking keeps answers fast; override with GOOGLE_THINKING_LEVEL.
        return { google: { thinkingConfig: { thinkingLevel: (process.env.GOOGLE_THINKING_LEVEL || "low") as "low" } } };
      case "openai":
        return {
          openai: {
            promptCacheKey: `doubtvision-${req.task}`,
            // Minimal reasoning for small classification/outline calls (non-reasoning models ignore it).
            ...(req.effort === "low" ? { reasoningEffort: "low" } : {}),
          },
        };
      default:
        return undefined;
    }
  };

  const common = (req: LlmRequest, modelId: string) => {
    const po = providerOptions(req);
    return {
      model: makeModel(provider, modelId),
      instructions: instructionsFor(req),
      maxOutputTokens: req.maxTokens,
      temperature: req.temperature,
      // A hung call fails after LLM_CALL_TIMEOUT_MS instead of stalling the lesson for minutes.
      abortSignal: withTimeout(req.signal, callTimeoutMs()),
      maxRetries: 1,
      ...(po ? { providerOptions: po } : {}),
      ...(req.messages ? { messages: req.messages } : { prompt: req.prompt ?? "" }),
    };
  };

  const report = (req: LlmRequest, u: LanguageModelUsage | undefined, modelId: string) => {
    if (!req.onUsage || !u) return;
    req.onUsage({
      model: modelId,
      inputTokens: u.inputTokens,
      outputTokens: u.outputTokens,
      cachedInputTokens: u.inputTokenDetails?.cacheReadTokens,
    });
  };

  return {
    name: provider,
    modelFor: (role) => cfg.models[role],
    async generate(req) {
      const once = async (modelId: string) => {
        const { text, usage } = await generateText(common(req, modelId) as Parameters<typeof generateText>[0]);
        report(req, usage, modelId);
        return text;
      };
      const primary = cfg.models[req.role];
      try {
        return await once(primary);
      } catch (e) {
        const fb = fallbackFor(req.role);
        if (!fb || req.signal?.aborted || !isOverloadError(e)) throw e;
        console.warn(`[llm] ${primary} busy/slow (${(e as Error).message?.slice(0, 80)}); retrying ${req.task} on ${fb}`);
        return once(fb);
      }
    },
    async *stream(req) {
      const run = (modelId: string) => streamText(common(req, modelId) as Parameters<typeof streamText>[0]);
      let modelId = cfg.models[req.role];
      let result = run(modelId);
      let started = false;
      try {
        for await (const chunk of result.textStream) {
          started = true;
          yield chunk;
        }
      } catch (e) {
        const fb = fallbackFor(req.role);
        // Only switch models if nothing has been streamed yet.
        if (started || !fb || req.signal?.aborted || !isOverloadError(e)) throw e;
        console.warn(`[llm] ${modelId} busy/slow; streaming ${req.task} on ${fb}`);
        modelId = fb;
        result = run(fb);
        for await (const chunk of result.textStream) yield chunk;
      }
      try {
        report(req, await result.usage, modelId);
      } catch {
        /* usage is optional */
      }
    },
  };
}
