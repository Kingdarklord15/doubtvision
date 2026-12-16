import "server-only";
import { getConfig } from "@/lib/config";
import { createDemoClient } from "./demo";
import { createProviderClient } from "./provider";
import type { LlmClient } from "./types";

export * from "./types";
export { generateValidated, extractJson, LlmJsonError } from "./json";

let cached: { key: string; client: LlmClient } | null = null;

/** Returns the configured LLM client, or the offline demo client when no API key is set. */
export function getLlm(): LlmClient {
  // Re-check the config each call so adding a key to .env.local takes effect without stale demo mode.
  const { provider, models } = getConfig();
  const key = `${provider}|${models.draft}|${models.review}|${models.chat}|${models.clarify}|${models.fallback}`;
  if (cached?.key === key) return cached.client;
  cached = { key, client: provider === "demo" ? createDemoClient() : createProviderClient(provider) };
  return cached.client;
}

export function isDemoMode(): boolean {
  return getConfig().provider === "demo";
}
