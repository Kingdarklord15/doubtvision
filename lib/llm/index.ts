import "server-only";
import { getConfig } from "@/lib/config";
import { createDemoClient } from "./demo";
import { createProviderClient } from "./provider";
import type { LlmClient } from "./types";

export * from "./types";
export { generateValidated, extractJson, LlmJsonError } from "./json";

let cached: LlmClient | null = null;

/** Returns the configured LLM client, or the offline demo client when no API key is set. */
export function getLlm(): LlmClient {
  if (cached) return cached;
  const { provider } = getConfig();
  cached = provider === "demo" ? createDemoClient() : createProviderClient(provider);
  return cached;
}

export function isDemoMode(): boolean {
  return getConfig().provider === "demo";
}
