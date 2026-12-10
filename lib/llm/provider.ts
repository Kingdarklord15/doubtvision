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

  const common = (req: LlmRequest) => ({
    model: model(req.role),
    instructions: req.instructions,
    maxOutputTokens: req.maxTokens,
    temperature: req.temperature,
    abortSignal: req.signal,
    maxRetries: 1,
    // Gemini "thinks" before answering by default, which made lessons very slow.
    // Low thinking keeps answers fast; override with GOOGLE_THINKING_LEVEL.
    ...(provider === "google"
      ? { providerOptions: { google: { thinkingConfig: { thinkingLevel: (process.env.GOOGLE_THINKING_LEVEL || "low") as "low" } } } }
      : {}),
    // OpenAI reasoning models: minimal effort for small classification/outline calls
    // (non-reasoning models ignore it with a warning).
    ...(provider === "openai" && req.effort === "low" ? { providerOptions: { openai: { reasoningEffort: "low" } } } : {}),
    ...(req.messages ? { messages: req.messages } : { prompt: req.prompt ?? "" }),
  });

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
