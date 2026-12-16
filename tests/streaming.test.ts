import { describe, expect, it } from "vitest";
import { createDemoClient } from "@/lib/llm/demo";
import { DEMO_KINEMATICS, DEMO_PRODUCT_RULE } from "@/lib/llm/demo-lessons";
import type { LlmClient, LlmRequest } from "@/lib/llm/types";
import { generateLesson } from "@/lib/pipeline/lesson";
import { isRunning, watchRun } from "@/lib/pipeline/shared-run";
import { createLessonStreamParser } from "@/lib/pipeline/stream-parser";
import type { LessonEvent } from "@/lib/schema/events";
import type { Lesson } from "@/lib/schema/lesson";
import type { Store } from "@/lib/storage";

const store = (): Store => {
  const m = new Map<string, Lesson>();
  return {
    kind: "memory",
    getLesson: async (id) => m.get(id) ?? null,
    saveLesson: async (l) => void m.set(l.id, l),
    saveReport: async () => {},
    saveChat: async () => {},
  };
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
      {
        doubt: "why is v = u + at",
        meaning: "v = u + at",
        topicKey: "k",
        level: "class12",
        language: "en",
      },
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
    expect(metas.at(-1)).toMatchObject({
      sceneCount: 8,
      lesson: { practiceQuestion: DEMO_KINEMATICS.practiceQuestion },
    });
    expect(events.at(-1)).toMatchObject({ type: "done", sceneCount: 8 });
  });

  it("demo provider still produces fully checked seed lessons through the stream", async () => {
    const events: LessonEvent[] = [];
    await generateLesson(
      {
        doubt: "derivative of x^2 sin x",
        meaning: "derivative of x^2 sin x",
        topicKey: "d",
        level: "class12",
        language: "en",
      },
      {
        llm: createDemoClient(),
        store: store(),
        demo: true,
        maxTokens: { lesson: 1, repair: 1, review: 1 },
      },
      (e) => void events.push(e),
    );
    const scenes = events.flatMap((e) => (e.type === "scene" ? [e.scene] : []));
    expect(scenes).toHaveLength(8);
    expect(scenes.every((s) => s.verification.badge !== "unverified")).toBe(true);
  });
});

describe("instant start and scope", () => {
  const req = {
    doubt: "d",
    meaning: "m",
    topicKey: "t",
    level: "class12" as const,
    language: "en",
  };
  const limits = { lesson: 1, repair: 1, review: 1 };

  it("sends the title before its review is back, then replaces it with the reviewed one", async () => {
    let reviewDone = false;
    const llm: LlmClient = {
      name: "fake",
      async generate() {
        await new Promise((r) => setTimeout(r, 20));
        reviewDone = true;
        return '{"pass":true,"issues":[]}';
      },
      async *stream() {
        yield JSON.stringify(DEMO_PRODUCT_RULE);
      },
    };
    const events: LessonEvent[] = [];
    let previewBeforeReview = false;
    await generateLesson(req, { llm, store: store(), demo: false, maxTokens: limits }, (e) => {
      if (e.type === "preview") previewBeforeReview = !reviewDone;
      events.push(e);
    });
    expect(previewBeforeReview).toBe(true);
    const preview = events.find((e) => e.type === "preview");
    expect(preview?.type === "preview" && preview.scene.verification.badge).toBe("checking");
    const first = events.find((e) => e.type === "scene");
    expect(first?.type === "scene" && [first.index, first.scene.verification.badge]).toEqual([
      0,
      "reviewed",
    ]);
  });

  it("politely refuses anything that is not maths or science", async () => {
    const llm: LlmClient = {
      name: "fake",
      generate: async () => "{}",
      async *stream() {
        yield '{"title":"Cricket","level":"class10","subject":"other","assumedMeaning":"cricket","scenes":[],"practiceQuestion":{}}';
      },
    };
    await expect(
      generateLesson(req, { llm, store: store(), demo: false, maxTokens: limits }, () => {}),
    ).rejects.toThrow(/maths, physics, chemistry/);
  });
});

describe("shared runs", () => {
  it("two viewers of the same lesson share one generation, and it survives one leaving", async () => {
    let runs = 0;
    let finish = () => {};
    const gate = new Promise<void>((r) => (finish = r));
    const generate = async (emit: (e: LessonEvent) => void) => {
      runs++;
      emit({ type: "status", stage: "writing", message: "one" });
      await gate;
      emit({ type: "status", stage: "ready", message: "two" });
    };
    const a: string[] = [];
    const b: string[] = [];
    const push = (list: string[]) => (e: LessonEvent) =>
      void (e.type === "status" && list.push(e.message));
    const first = watchRun("x", generate, push(a));
    first.leave();
    const second = watchRun("x", generate, push(b));
    expect(isRunning("x")).toBe(true);
    finish();
    await second.finished;
    expect(runs).toBe(1);
    expect(a).toEqual(["one"]);
    expect(b).toEqual(["one", "two"]);
    expect(isRunning("x")).toBe(false);
  });
});

describe("AI cut off half way", () => {
  it("shows the scenes that arrived but does not save the short lesson", async () => {
    const text = JSON.stringify(DEMO_PRODUCT_RULE);
    const llm: LlmClient = {
      name: "fake",
      generate: async () => '{"pass":true,"issues":[]}',
      async *stream() {
        yield text.slice(0, text.length / 2);
        throw new Error("connection lost");
      },
    };
    const s = store();
    const events: LessonEvent[] = [];
    await generateLesson(
      { doubt: "d", meaning: "m", topicKey: "cut", level: "class12", language: "en" },
      { llm, store: s, demo: false, maxTokens: { lesson: 1, repair: 1, review: 1 } },
      (e) => void events.push(e),
    );
    const done = events.at(-1);
    expect(done).toMatchObject({ type: "done", complete: false });
    expect(events.filter((e) => e.type === "scene").length).toBeGreaterThan(1);
    expect(done?.type === "done" && (await s.getLesson(done.lessonId))).toBeNull();
  });
});
