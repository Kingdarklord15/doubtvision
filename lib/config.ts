/**
 * Server-side configuration read from environment variables.
 * Never import this from client components (it reads secrets).
 */
import "server-only";

export type ProviderName = "openai" | "anthropic" | "google" | "demo";

const DEFAULT_MODELS: Record<Exclude<ProviderName, "demo">, { draft: string; review: string; chat: string }> = {
  openai: { draft: "gpt-5.4-mini", review: "gpt-5.5", chat: "gpt-5.4-mini" },
  anthropic: { draft: "claude-haiku-5-5", review: "claude-sonnet-5-5", chat: "claude-haiku-5-5" },
  // Flash for reviewing too: Pro is much slower and has tight free-tier limits. Set REVIEW_MODEL=gemini-pro-latest for a stricter review.
  google: { draft: "gemini-flash-latest", review: "gemini-flash-latest", chat: "gemini-flash-latest" },
};

/** A different model to try once when the main one is overloaded (Google's "high demand" errors are common). */
const DEFAULT_FALLBACK: Record<Exclude<ProviderName, "demo">, string> = {
  openai: "",
  anthropic: "",
  google: "gemini-flash-lite-latest",
};

const KEY_ENV: Record<Exclude<ProviderName, "demo">, string> = {
  openai: "OPENAI_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
  google: "GOOGLE_GENERATIVE_AI_API_KEY",
};

function int(name: string, fallback: number): number {
  const v = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(v) && v > 0 ? v : fallback;
}

/** Picks the provider: explicit LLM_PROVIDER, else the first provider with a key, else demo mode. */
function resolveProvider(): ProviderName {
  const explicit = process.env.LLM_PROVIDER?.trim().toLowerCase() as ProviderName | undefined;
  if (explicit === "demo") return "demo";
  if (explicit && explicit in KEY_ENV) {
    return process.env[KEY_ENV[explicit as keyof typeof KEY_ENV]] ? explicit : "demo";
  }
  for (const p of Object.keys(KEY_ENV) as (keyof typeof KEY_ENV)[]) {
    if (process.env[KEY_ENV[p]]) return p;
  }
  return "demo";
}

export function getConfig() {
  const provider = resolveProvider();
  const defaults = provider === "demo" ? { draft: "demo", review: "demo", chat: "demo" } : DEFAULT_MODELS[provider];
  return {
    provider,
    models: {
      /** Cheaper model: drafts lessons, repairs scenes, clarifies doubts. */
      draft: process.env.DRAFT_MODEL || defaults.draft,
      /** Stronger model: the strict-teacher reviewer. */
      review: process.env.REVIEW_MODEL || defaults.review,
      /** Tutor chat model. */
      chat: process.env.CHAT_MODEL || defaults.chat,
      /** Clarify classifier: the cheapest/fastest model you have (defaults to the draft model). */
      clarify: process.env.CLARIFY_MODEL || process.env.DRAFT_MODEL || defaults.draft,
      /**
       * Used once when a call fails because the model is overloaded, rate-limited or
       * too slow (clarify / plan / scenes / repair / chat — never the reviewer).
       * FALLBACK_MODEL=none disables it.
       */
      fallback:
        process.env.FALLBACK_MODEL === "none" ? "" : process.env.FALLBACK_MODEL || (provider === "demo" ? "" : DEFAULT_FALLBACK[provider]),
    },
    maxTokens: {
      clarify: int("MAX_TOKENS_CLARIFY", 300),
      lesson: int("MAX_TOKENS_LESSON", 4000),
      plan: int("MAX_TOKENS_PLAN", 900),
      scene: int("MAX_TOKENS_SCENE", 1400),
      repair: int("MAX_TOKENS_REPAIR", 1000),
      review: int("MAX_TOKENS_REVIEW", 700),
      chat: int("MAX_TOKENS_CHAT", 700),
    },
    rateLimit: {
      lessonPerHour: int("RATE_LIMIT_LESSONS_PER_HOUR", 20),
      chatPerHour: int("RATE_LIMIT_CHAT_PER_HOUR", 120),
      clarifyPerHour: int("RATE_LIMIT_CLARIFY_PER_HOUR", 60),
    },
    tts: {
      provider: (process.env.TTS_PROVIDER || "none") as "none" | "google" | "openai" | "elevenlabs",
      googleModel: process.env.GOOGLE_TTS_MODEL || "gemini-3.8-flash-tts",
      googleVoice: process.env.GOOGLE_TTS_VOICE || "Kore",
      openaiVoice: process.env.OPENAI_TTS_VOICE || "alloy",
      openaiModel: process.env.OPENAI_TTS_MODEL || "gpt-4o-mini-tts",
      elevenKey: process.env.ELEVENLABS_API_KEY || "",
      elevenVoice: process.env.ELEVENLABS_VOICE_ID || "",
    },
    supabase: {
      url: process.env.SUPABASE_URL || "",
      serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY || "",
    },
  };
}

export type AppConfig = ReturnType<typeof getConfig>;
