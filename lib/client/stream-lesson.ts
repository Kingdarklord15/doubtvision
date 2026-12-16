"use client";
/** Asks the server for a lesson and reports each piece as it arrives. Resolves with the whole lesson. */
import type { LessonEvent } from "@/lib/schema/events";
import type { Lesson, VerifiedScene } from "@/lib/schema/lesson";

type Meta = Omit<Lesson, "scenes">;

interface Callbacks {
  onStatus(message: string): void;
  onMeta(meta: Meta): void;
  /** All scenes so far. An empty last place means "one more is coming". */
  onScenes(scenes: (VerifiedScene | undefined)[]): void;
}

export interface StreamedLesson {
  lesson: Lesson;
  /** false = the AI was cut off half way, so the lesson is short. */
  complete: boolean;
}

/** The server sends one JSON object per line. */
async function* readLines(body: ReadableStream<Uint8Array>): AsyncGenerator<LessonEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let rest = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    const lines = (rest + decoder.decode(value, { stream: true })).split("\n");
    rest = lines.pop() ?? "";
    for (const line of lines) if (line.trim()) yield JSON.parse(line);
  }
}

export async function streamLesson(
  request: { doubt: string; meaning: string; topicKey: string; level: string },
  on: Callbacks,
): Promise<StreamedLesson> {
  const res = await fetch("/api/lesson", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...request, language: "en" }),
  });
  if (!res.ok || !res.body) {
    const problem = await res.json().catch(() => ({}));
    throw new Error(
      problem.error ?? "The lesson couldn't start. Check your connection and try again.",
    );
  }

  let meta: Meta | null = null;
  let total: number | undefined; // known at once for saved lessons, otherwise only at the end
  const scenes: VerifiedScene[] = [];
  const showScenes = () =>
    on.onScenes(Array.from({ length: total ?? scenes.length + 1 }, (_, i) => scenes[i]));

  for await (const event of readLines(res.body)) {
    switch (event.type) {
      case "status":
        on.onStatus(event.message);
        break;
      case "meta":
        meta = event.lesson;
        total = event.sceneCount;
        on.onMeta(meta);
        showScenes();
        break;
      case "preview":
        on.onScenes([event.scene, undefined]);
        break;
      case "scene":
        scenes[event.index] = event.scene;
        showScenes();
        break;
      case "error":
        throw new Error(event.message);
      case "done":
        if (!meta) throw new Error("The lesson came back empty. Please try again.");
        on.onScenes([...scenes]);
        return { lesson: { ...meta, scenes }, complete: event.complete };
    }
  }
  throw new Error("The connection dropped before the lesson finished. Please try again.");
}
