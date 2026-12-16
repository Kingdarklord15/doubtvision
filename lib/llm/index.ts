import "server-only";
import { getConfig, type ProviderName } from "@/lib/config";
import { createDemoClient } from "./demo";
import type { LlmClient } from "./types";

export * from "./types";
export { generateValidated, extractJson, LlmJsonError } from "./json";

/** The real AI client is loaded on first use, so demo mode never loads it at all. */
function createLazyProvider(provider: Exclude<ProviderName, "demo">): LlmClient {
  let real: Promise<LlmClient> | undefined;
  const load = () => (real ??= import("./provider").then((m) => m.createProviderClient(provider)));
  return {
    name: provider,
    generate: async (req) => (await load()).generate(req),
    async *stream(req) {
      yield* (await load()).stream(req);
    },
  };
}

let cached: { key: string; client: LlmClient } | null = null;

/** Returns the configured LLM client, or the offline demo client when no API key is set. */
export function getLlm(): LlmClient {
  // Re-check the config each call so adding a key to .env.local takes effect without stale demo mode.
  const { provider, models } = getConfig();
  const key = `${provider}|${models.draft}|${models.review}|${models.chat}`;
  if (cached?.key === key) return cached.client;
  cached = { key, client: provider === "demo" ? createDemoClient() : createLazyProvider(provider) };
  return cached.client;
}

export function isDemoMode(): boolean {
  return getConfig().provider === "demo";
}
