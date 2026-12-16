/**
 * Coping with a busy AI provider. Gemini sometimes answers "high demand", or hangs
 * for minutes. Calls have a time limit, and a busy model is replaced once by a
 * lighter one (see provider.ts), so the student is not left waiting.
 */
const BUSY =
  /high demand|overloaded|unavailable|\b(429|500|502|503|504|529)\b|resource[_ ]exhausted|rate.?limit|too many requests|time.?out|timed out/i;

export function isBusyError(e: unknown): boolean {
  const err = e as {
    message?: string;
    statusCode?: number;
    lastError?: { message?: string; statusCode?: number };
  };
  return BUSY.test(
    [err?.statusCode, err?.message, err?.lastError?.statusCode, err?.lastError?.message].join(" "),
  );
}
