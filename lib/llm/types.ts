export type LlmTask = "clarify" | "plan" | "scene" | "lesson" | "repair" | "review" | "chat" | "miniScene";
export type LlmRole = "draft" | "review" | "chat" | "clarify";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface LlmRequest {
  task: LlmTask;
  role: LlmRole;
  /** System instructions (from /lib/prompts). */
  instructions: string;
  prompt?: string;
  messages?: ChatMessage[];
  maxTokens: number;
  temperature?: number;
  /** "low" = ask the provider for minimal reasoning/thinking (clarify, plan). */
  effort?: "low";
  /** Structured input used only by the offline demo provider. */
  demoInput?: unknown;
  signal?: AbortSignal;
  /** Called once with token usage when the provider reports it (used for timing/cost logs). */
  onUsage?: (usage: LlmUsage) => void;
  /** Label for timing logs, e.g. { stage: "scene.draft", scene: 0 }. */
  trace?: { stage: string; scene?: number };
}

export interface LlmUsage {
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  /** Input tokens served from the provider's prompt cache. */
  cachedInputTokens?: number;
  /** True when the numbers are estimates (demo / simulated provider). */
  estimated?: boolean;
}

export interface LlmClient {
  readonly name: string;
  /** Model id used for a role (for logs). */
  modelFor?(role: LlmRole): string;
  generate(req: LlmRequest): Promise<string>;
  stream(req: LlmRequest): AsyncIterable<string>;
}

/** Rough token estimate (≈4 characters per token) for providers that don't report usage. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}
