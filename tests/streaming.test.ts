import { describe, expect, it } from "vitest";
import { createDemoClient } from "@/lib/llm/demo";
import { DEMO_KINEMATICS, DEMO_PRODUCT_RULE } from "@/lib/llm/demo-lessons";
import type { LlmClient, LlmRequest } from "@/lib/llm/types";
import { generateLesson } from "@/lib/pipeline/lesson";
import { createLessonStreamParser } from "@/lib/pipeline/stream-parser";
import type { LessonEvent } from "@/lib/schema/events";
import type { Lesson } from "@/lib/schema/lesson";
import type { Store } from "@/lib/storage";

const store = (): Store => {
  const m = new Map<string, Lesson>();
  return { kind: "memory", getLesson: async (id) => m.get(id) ?? null, saveLesson: async (l) => void m.set(l.id, l), saveReport: async () => {}, saveChat: async () => {} };
};

describe("lesson stream parser", () => {
  it("yields the header and each scene as soon as it closes, even split mid-string", () => {
    const text = JSON.stringify(DEMO_PRODUCT_RULE);
    const p = createLessonStreamParser();
    let meta: Record<string, unknown> | undefined;
    const scenes: unknown[] = [];
    const firstSceneAt: number[] = [];
    for (let i = 0; i < text.length; i += 7) {
      const u = p.push(text.slice(i, i + 7));
      if (u.meta) meta = u.meta;
      if (u.scenes.length && !firstSceneAt.length) firstSceneAt.push(i);
      scenes.push(...u.scenes);
    }
    expect(meta?.title).toBe(DEMO_PRODUCT_RULE.title);
    expect(scenes).toHaveLength(DEMO_PRODUCT_RULE.scenes.length);
    expect(scenes[3]).toEqual(DEMO_PRODUCT_RULE.scenes[3]);
    // First scene is available long before the lesson finishes.
    expect(firstSceneAt[0]).toBeLessThan(text.length / 4);
  });

  it("handles braces and quotes inside strings", () => {
    const p = createLessonStreamParser();
    const u = p.push('{"title":"a","scenes":[{"id":"s1","narration":"say \\"}{\\" ok","x":"{"}');
    expect(u.scenes).toEqual([{ id: "s1", narration: 'say "}{" ok', x: "{" }]);
  });
});

describe("streamed generation", () => {
  /** Streams the lesson in chunks and records when each call happens. */
  function streamingLlm(lesson: object) {
    const log: string[] = [];
    const llm: LlmClient = {
      name: "fake",
      async generate(req: LlmRequest) {
        log.push(req.task);
        if (req.task === "review") return '{"pass":true,"issues":[]}';
        throw new Error(`unexpected ${req.task}`);
      },
      async *stream() {
        const t = JSON.stringify(lesson);
        for (let i = 0; i < t.length; i += 50) {
          log.push("chunk");
          yield t.slice(i, i + 50);
        }
      },
    };
    return { llm, log };
  }

  it("reviews scene 1 alone, then 2–3, then the rest (4 LLM calls), emitting in order", async () => {
    const { llm, log } = streamingLlm(DEMO_KINEMATICS);
    const events: LessonEvent[] = [];
    await generateLesson(
      { doubt: "why is v = u + at", meaning: "v = u + at", topicKey: "k", level: "class12", language: "en" },
      { llm, store: store(), demo: false, maxTokens: { lesson: 1, repair: 1, review: 1 } },
      (e) => void events.push(e),
    );
    expect(log.filter((x) => x === "review")).toHaveLength(3);
    // The first review starts while the script is still streaming.
    const firstReview = log.indexOf("review");
    expect(log.slice(firstReview).includes("chunk")).toBe(true);
    const idx = events.flatMap((e) => (e.type === "scene" ? [e.index] : []));
    expect(idx).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    const metas = events.filter((e) => e.type === "meta");
    expect(metas.at(-1)).toMatchObject({ sceneCount: 8, lesson: { practiceQuestion: DEMO_KINEMATICS.practiceQuestion } });
    expect(events.at(-1)).toMatchObject({ type: "done", sceneCount: 8 });
  });

  it("demo provider still produces fully checked seed lessons through the stream", async () => {
    const events: LessonEvent[] = [];
    await generateLesson(
      { doubt: "derivative of x^2 sin x", meaning: "derivative of x^2 sin x", topicKey: "d", level: "class12", language: "en" },
      { llm: createDemoClient(), store: store(), demo: true, maxTokens: { lesson: 1, repair: 1, review: 1 } },
      (e) => void events.push(e),
    );
    const scenes = events.flatMap((e) => (e.type === "scene" ? [e.scene] : []));
    expect(scenes).toHaveLength(8);
    expect(scenes.every((s) => s.verification.badge !== "unverified")).toBe(true);
  });
});
