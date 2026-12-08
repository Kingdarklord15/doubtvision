export type LlmTask = "clarify" | "lesson" | "repair" | "review" | "chat" | "miniScene";
export type LlmRole = "draft" | "review" | "chat";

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
  /** Structured input used only by the offline demo provider. */
  demoInput?: unknown;
  signal?: AbortSignal;
}

export interface LlmClient {
  readonly name: string;
  generate(req: LlmRequest): Promise<string>;
  stream(req: LlmRequest): AsyncIterable<string>;
}
