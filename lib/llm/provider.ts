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
  const model = (role: LlmRole) => makeModel(provider, cfg.models[role]);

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

  const common = (req: LlmRequest) => {
    const po = providerOptions(req);
    return {
      model: model(req.role),
      instructions: instructionsFor(req),
      maxOutputTokens: req.maxTokens,
      temperature: req.temperature,
      abortSignal: req.signal,
      maxRetries: 1,
      ...(po ? { providerOptions: po } : {}),
      ...(req.messages ? { messages: req.messages } : { prompt: req.prompt ?? "" }),
    };
  };

  const report = (req: LlmRequest, u: LanguageModelUsage | undefined) => {
    if (!req.onUsage || !u) return;
    req.onUsage({
      model: cfg.models[req.role],
      inputTokens: u.inputTokens,
      outputTokens: u.outputTokens,
      cachedInputTokens: u.inputTokenDetails?.cacheReadTokens,
    });
  };

  return {
    name: provider,
    modelFor: (role) => cfg.models[role],
    async generate(req) {
      const { text, usage } = await generateText(common(req) as Parameters<typeof generateText>[0]);
      report(req, usage);
      return text;
    },
    async *stream(req) {
      const result = streamText(common(req) as Parameters<typeof streamText>[0]);
      for await (const chunk of result.textStream) yield chunk;
      try {
        report(req, await result.usage);
      } catch {
        /* usage is optional */
      }
    },
  };
}
