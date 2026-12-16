/**
 * Time cap for the deterministic checkers.
 *
 * The checkers are synchronous, so a timer cannot interrupt them. Instead the
 * expensive loops call assertTime() and stop with CheckTimeout once the current
 * deadline has passed; the scene then shows "⚠ unverified: check timed out"
 * rather than hanging. (A single math.js call that is itself slow can still
 * overrun by its own duration; hard isolation would need a worker thread, which
 * the measured check times — a few ms per scene — don't justify.)
 */
export const CHECK_TIMEOUT_MESSAGE = "check timed out";

export class CheckTimeout extends Error {
  constructor() {
    super(CHECK_TIMEOUT_MESSAGE);
    this.name = "CheckTimeout";
  }
}

let deadline = Number.POSITIVE_INFINITY;

export function withDeadline<T>(at: number, fn: () => T): T {
  const prev = deadline;
  deadline = Math.min(prev, at);
  try {
    return fn();
  } finally {
    deadline = prev;
  }
}

export function pastDeadline(): boolean {
  return performance.now() > deadline;
}

export function assertTime() {
  if (pastDeadline()) throw new CheckTimeout();
}

export function isTimeoutError(msg: string): boolean {
  return msg.includes(CHECK_TIMEOUT_MESSAGE);
}

/** Default time cap for one scene's checks (CHECK_TIME_LIMIT_MS overrides). Lives here so callers needn't load math.js. */
export function checkTimeLimitMs(): number {
  const v = Number.parseInt(process.env.CHECK_TIME_LIMIT_MS ?? "", 10);
  return Number.isFinite(v) && v >= 0 ? v : 1500;
}
