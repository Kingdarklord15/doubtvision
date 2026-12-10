/**
 * Lightweight per-request timing. Records a span for every stage (clarify,
 * plan, per-scene draft / checks / review / repair, TTS) with the model and
 * token counts where the provider reports them, then summarises the request
 * in one log line.
 *
 * No dependencies and no globals: create one Timing per request and pass it
 * down. Everything is optional, so code paths without a Timing still work.
 */
import type { LlmClient, LlmRequest, LlmUsage } from "@/lib/llm/types";

export interface Span {
  stage: string;
  /** 0-based scene index, for per-scene stages. */
  scene?: number;
  startMs: number;
  endMs?: number;
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
  cachedInputTokens?: number;
  /** True when tokens are estimated (demo/simulated provider), not reported by a real API. */
  estimated?: boolean;
  error?: string;
}

export interface TimingSummary {
  totalMs: number;
  /** Request start → first scene emitted (null if no scene was emitted). */
  ttfsMs: number | null;
  llmCalls: number;
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
  tokensEstimated: boolean;
  byStage: Record<string, { count: number; ms: number }>;
}

const now = () => performance.now();

export class Timing {
  readonly t0: number;
  readonly spans: Span[] = [];
  readonly marks: Record<string, number> = {};
  private endedAt: number | null = null;

  constructor(t0 = now()) {
    this.t0 = t0;
  }

  /** Starts a span; call the returned function to end it. */
  start(stage: string, extra: Partial<Span> = {}): (end?: Partial<Span>) => Span {
    const span: Span = { stage, startMs: now() - this.t0, ...extra };
    this.spans.push(span);
    return (end = {}) => {
      Object.assign(span, end);
      if (span.endMs === undefined) span.endMs = now() - this.t0;
      return span;
    };
  }

  async time<T>(stage: string, fn: () => Promise<T> | T, extra: Partial<Span> = {}): Promise<T> {
    const end = this.start(stage, extra);
    try {
      const out = await fn();
      end();
      return out;
    } catch (e) {
      end({ error: (e as Error).message?.slice(0, 200) });
      throw e;
    }
  }

  /** Records a named instant (first time only), e.g. "firstScene". */
  mark(name: string) {
    if (this.marks[name] === undefined) this.marks[name] = now() - this.t0;
  }

  end() {
    if (this.endedAt === null) this.endedAt = now() - this.t0;
  }

  summary(): TimingSummary {
    const totalMs = this.endedAt ?? now() - this.t0;
    const byStage: TimingSummary["byStage"] = {};
    let inputTokens = 0;
    let outputTokens = 0;
    let cachedInputTokens = 0;
    let llmCalls = 0;
    let tokensEstimated = false;
    for (const s of this.spans) {
      const key = s.stage;
      const b = (byStage[key] ??= { count: 0, ms: 0 });
      b.count++;
      b.ms += (s.endMs ?? totalMs) - s.startMs;
      if (s.model !== undefined) {
        llmCalls++;
        inputTokens += s.inputTokens ?? 0;
        outputTokens += s.outputTokens ?? 0;
        cachedInputTokens += s.cachedInputTokens ?? 0;
        tokensEstimated ||= !!s.estimated;
      }
    }
    return {
      totalMs,
      ttfsMs: this.marks.firstScene ?? null,
      llmCalls,
      inputTokens,
      outputTokens,
      cachedInputTokens,
      tokensEstimated,
      byStage,
    };
  }

  /** One-line summary for server logs. */
  line(label = "lesson"): string {
    const s = this.summary();
    const stages = Object.entries(s.byStage)
      .map(([k, v]) => `${k}=${v.count}×/${Math.round(v.ms)}ms`)
      .join(" ");
    const est = s.tokensEstimated ? "~" : "";
    return (
      `[timing] ${label} ttfs=${s.ttfsMs === null ? "-" : Math.round(s.ttfsMs)}ms total=${Math.round(s.totalMs)}ms ` +
      `llm=${s.llmCalls} in=${est}${s.inputTokens} out=${est}${s.outputTokens} cached=${s.cachedInputTokens} | ${stages}`
    );
  }
}

/**
 * Wraps an LLM client so every call becomes a span named after req.trace.stage
 * (or the task), with the model and the token usage the provider reports.
 */
export function timedLlm(llm: LlmClient, timing: Timing): LlmClient {
  const open = (req: LlmRequest) => {
    const end = timing.start(req.trace?.stage ?? req.task, {
      scene: req.trace?.scene,
      model: llm.modelFor?.(req.role) ?? llm.name,
    });
    let usage: LlmUsage | undefined;
    const wrapped: LlmRequest = {
      ...req,
      onUsage: (u) => {
        usage = u;
        req.onUsage?.(u);
      },
    };
    const close = (error?: string) =>
      end({
        ...(usage
          ? {
              inputTokens: usage.inputTokens,
              outputTokens: usage.outputTokens,
              cachedInputTokens: usage.cachedInputTokens,
              estimated: usage.estimated,
            }
          : {}),
        ...(error ? { error } : {}),
      });
    return { wrapped, close };
  };
  return {
    name: llm.name,
    modelFor: llm.modelFor,
    async generate(req) {
      const { wrapped, close } = open(req);
      try {
        const out = await llm.generate(wrapped);
        close();
        return out;
      } catch (e) {
        close((e as Error).message?.slice(0, 200));
        throw e;
      }
    },
    async *stream(req) {
      const { wrapped, close } = open(req);
      try {
        for await (const c of llm.stream(wrapped)) yield c;
        close();
      } catch (e) {
        close((e as Error).message?.slice(0, 200));
        throw e;
      }
    },
  };
}
