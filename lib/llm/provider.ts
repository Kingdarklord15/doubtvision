/**
 * Real LLM client built on the Vercel AI SDK. The provider and models come
 * from env vars (see lib/config.ts), so switching providers needs no code change.
 */
import "server-only";
import { generateText, streamText, type LanguageModel } from "ai";
import { getConfig, type ProviderName } from "@/lib/config";
import { isBusyError } from "./busy";
import type { LlmClient, LlmRequest, LlmRole } from "./types";

/** Loads only the SDK of the provider in use, so the server starts faster. */
async function makeModel(
  provider: Exclude<ProviderName, "demo">,
  modelId: string,
): Promise<LanguageModel> {
  switch (provider) {
    case "openai": {
      const { createOpenAI } = await import("@ai-sdk/openai");
      return createOpenAI({ apiKey: process.env.OPENAI_API_KEY })(modelId);
    }
    case "anthropic": {
      const { createAnthropic } = await import("@ai-sdk/anthropic");
      return createAnthropic({ apiKey: process.env.ANTHROPIC_API_KEY })(modelId);
    }
    case "google": {
      const { createGoogleGenerativeAI } = await import("@ai-sdk/google");
      return createGoogleGenerativeAI({ apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY })(
        modelId,
      );
    }
  }
}

export function createProviderClient(provider: Exclude<ProviderName, "demo">): LlmClient {
  const cfg = getConfig();
  const loaded = new Map<string, Promise<LanguageModel>>();
  const load = (modelId: string) => {
    if (!loaded.has(modelId)) loaded.set(modelId, makeModel(provider, modelId));
    return loaded.get(modelId)!;
  };

  /** The models to try, in order. The reviewer never drops to a weaker one: its scenes are shown as unverified instead. */
  const modelsFor = (role: LlmRole) => {
    const main = cfg.models[role];
    const { fallback } = cfg.models;
    return role === "review" || !fallback || fallback === main ? [main] : [main, fallback];
  };

  async function callOptions(req: LlmRequest, modelId: string, canSwitch: boolean) {
    return {
      model: await load(modelId),
      instructions: req.instructions,
      maxOutputTokens: req.maxTokens,
      temperature: req.temperature,
      abortSignal: req.signal,
      maxRetries: canSwitch ? 0 : 1, // switching model is faster than waiting for the busy one
      // Gemini "thinks" before answering by default, which made lessons very slow.
      // Low thinking keeps answers fast; override with GOOGLE_THINKING_LEVEL.
      ...(provider === "google"
        ? {
            providerOptions: {
              google: {
                thinkingConfig: {
                  thinkingLevel: (process.env.GOOGLE_THINKING_LEVEL || "low") as "low",
                },
              },
            },
          }
        : {}),
      ...(req.messages ? { messages: req.messages } : { prompt: req.prompt ?? "" }),
    };
  }

  async function generateFrom(
    modelId: string,
    req: LlmRequest,
    canSwitch: boolean,
  ): Promise<string> {
    const limit = req.task === "clarify" ? cfg.timeoutMs.clarify : cfg.timeoutMs.answer;
    const options = (await callOptions(req, modelId, canSwitch)) as Parameters<
      typeof generateText
    >[0];
    const { text } = await generateText({
      ...options,
      timeout: { totalMs: req.task === "lesson" ? limit * 2 : limit },
    });
    return text;
  }

  /**
   * Streams from one model, and cancels it when nothing arrives for a while. (The SDK's own
   * stream timeout does not notice a connection that opens and then stays silent.)
   */
  async function* streamFrom(
    modelId: string,
    req: LlmRequest,
    canSwitch: boolean,
  ): AsyncGenerator<string> {
    const options = (await callOptions(req, modelId, canSwitch)) as Parameters<
      typeof streamText
    >[0];
    const silence = new AbortController();
    const startTimer = () => setTimeout(() => silence.abort(), cfg.timeoutMs.silence);
    let timer = startTimer();
    let failure: unknown;
    try {
      const { textStream } = streamText({
        ...options,
        abortSignal: req.signal ? AbortSignal.any([req.signal, silence.signal]) : silence.signal,
        onError: ({ error }) => void (failure = error), // the SDK reports errors here instead of throwing them
      });
      for await (const chunk of textStream) {
        clearTimeout(timer);
        yield chunk;
        timer = startTimer();
      }
    } finally {
      clearTimeout(timer);
    }
    if (silence.signal.aborted) throw new Error("The AI timed out");
    if (failure && !req.signal?.aborted) throw failure;
  }

  return {
    name: provider,
    async generate(req) {
      const [main, fallback] = modelsFor(req.role);
      try {
        return await generateFrom(main, req, !!fallback);
      } catch (e) {
        if (!fallback || req.signal?.aborted || !isBusyError(e)) throw e;
        console.warn(`[llm] ${main} is busy, trying ${fallback} for ${req.task}`);
        return generateFrom(fallback, req, false);
      }
    },
    async *stream(req) {
      const [main, fallback] = modelsFor(req.role);
      let started = false;
      try {
        for await (const chunk of streamFrom(main, req, !!fallback)) {
          started = true;
          yield chunk;
        }
      } catch (e) {
        // Switch only if nothing was sent yet; half an answer from each model would make no sense.
        if (started || !fallback || req.signal?.aborted || !isBusyError(e)) throw e;
        console.warn(`[llm] ${main} is busy, trying ${fallback} for ${req.task}`);
        yield* streamFrom(fallback, req, false);
      }
    },
  };
}
