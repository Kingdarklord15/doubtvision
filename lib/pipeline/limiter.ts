/**
 * Priority concurrency limiter for LLM calls within one lesson.
 *
 * At most `max` jobs run at once; waiting jobs start lowest priority number
 * first (priority = scene index, so earlier scenes are never stuck behind
 * later ones). Priority 0 (scene 1) bypasses the limit entirely so nothing can
 * block the first scene.
 */
export type RunLimited = <T>(fn: () => Promise<T>, priority: number) => Promise<T>;

export function createLimiter(max: number): RunLimited & { active(): number; queued(): number } {
  let active = 0;
  let seq = 0;
  const queue: { priority: number; seq: number; start: () => void }[] = [];

  const pump = () => {
    while (active < max && queue.length) {
      queue.sort((a, b) => a.priority - b.priority || a.seq - b.seq);
      const job = queue.shift()!;
      active++;
      job.start();
    }
  };

  const run = (<T>(fn: () => Promise<T>, priority: number): Promise<T> => {
    if (priority <= 0) return fn();
    return new Promise<T>((resolve, reject) => {
      queue.push({
        priority,
        seq: seq++,
        start: () => {
          Promise.resolve()
            .then(fn)
            .then(resolve, reject)
            .finally(() => {
              active--;
              pump();
            });
        },
      });
      pump();
    });
  }) as RunLimited & { active(): number; queued(): number };
  run.active = () => active;
  run.queued = () => queue.length;
  return run;
}

export function concurrencyFromEnv(fallback = 4): number {
  const v = Number.parseInt(process.env.LESSON_CONCURRENCY ?? "", 10);
  return Number.isFinite(v) && v > 0 ? Math.min(v, 16) : fallback;
}
