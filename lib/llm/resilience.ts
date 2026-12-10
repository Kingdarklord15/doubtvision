/**
 * Handling a busy or slow provider: a hard time limit per call, and a check for
 * "the model is overloaded / rate-limited / timed out" errors, which are worth
 * retrying once on a fallback model (see lib/llm/provider.ts).
 */
const OVERLOAD =
  /high demand|overloaded|unavailable|\b(429|500|502|503|504|529)\b|resource[_ ]exhausted|rate.?limit|too many requests|timed? ?out|timeout|aborted due to timeout/i;

export function isOverloadError(e: unknown): boolean {
  const err = e as { message?: string; statusCode?: number; lastError?: { statusCode?: number; message?: string }; name?: string };
  if (err?.name === "TimeoutError") return true;
  const status = err?.statusCode ?? err?.lastError?.statusCode;
  if (status && [429, 500, 502, 503, 504, 529].includes(status)) return true;
  return OVERLOAD.test(`${err?.message ?? ""} ${err?.lastError?.message ?? ""}`);
}

/** Per-call time limit (LLM_CALL_TIMEOUT_MS, default 45 s), combined with the caller's abort signal. */
export function callTimeoutMs(): number {
  const v = Number.parseInt(process.env.LLM_CALL_TIMEOUT_MS ?? "", 10);
  return Number.isFinite(v) && v > 0 ? v : 45_000;
}

export function withTimeout(signal: AbortSignal | undefined, ms: number): AbortSignal {
  const t = AbortSignal.timeout(ms);
  return signal ? AbortSignal.any([signal, t]) : t;
}
