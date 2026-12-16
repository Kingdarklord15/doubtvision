/**
 * One lesson, one generation. If a student refreshes the page, or two students
 * ask the same doubt at the same moment, everyone watches the same run instead
 * of paying the AI twice. A late viewer first gets everything sent so far.
 *
 * The run keeps going if a viewer leaves, so the finished lesson is still saved.
 */
import type { LessonEvent } from "@/lib/schema/events";

type Listener = (e: LessonEvent) => void;

interface Run {
  sent: LessonEvent[];
  listeners: Set<Listener>;
  finished: Promise<void>;
}

const runs = new Map<string, Run>();

export const isRunning = (id: string) => runs.has(id);

/** Joins the run for this lesson, starting it if nobody has yet. */
export function watchRun(
  id: string,
  generate: (emit: Listener) => Promise<void>,
  listener: Listener,
) {
  let run = runs.get(id);
  if (!run) {
    const started: Run = { sent: [], listeners: new Set(), finished: Promise.resolve() };
    const emit: Listener = (e) => {
      started.sent.push(e);
      for (const tell of started.listeners) tell(e);
    };
    runs.set(id, started);
    started.finished = generate(emit).finally(() => runs.delete(id));
    run = started;
  }
  const joined = run;
  joined.sent.forEach(listener);
  joined.listeners.add(listener);
  return {
    finished: joined.finished,
    leave: () => void joined.listeners.delete(listener),
  };
}
