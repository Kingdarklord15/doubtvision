import { describe, expect, it } from "vitest";
import { generateValidated } from "@/lib/llm/json";
import { createDemoClient } from "@/lib/llm/demo";
import { DEMO_KINEMATICS, DEMO_PRODUCT_RULE } from "@/lib/llm/demo-lessons";
import type { LlmClient, LlmRequest } from "@/lib/llm/types";
import { generateLesson } from "@/lib/pipeline/lesson";
import { verifyScenes } from "@/lib/pipeline/verify";
import type { LessonEvent } from "@/lib/schema/events";
import { LessonDraftSchema, SceneSchema, type Lesson } from "@/lib/schema/lesson";
import type { Store } from "@/lib/storage";

function memStore(): Store & { lessons: Map<string, Lesson> } {
  const lessons = new Map<string, Lesson>();
  return {
    kind: "memory",
    lessons,
    getLesson: async (id) => lessons.get(id) ?? null,
    saveLesson: async (l) => void lessons.set(l.id, l),
    saveReport: async () => {},
    saveChat: async () => {},
  };
}

/** A fake LLM whose answers are scripted per task. */
function fakeLlm(
  script: Partial<Record<LlmRequest["task"], (req: LlmRequest) => string>>,
): LlmClient & { calls: LlmRequest[] } {
  const calls: LlmRequest[] = [];
  return {
    name: "fake",
    calls,
    async generate(req) {
      calls.push(req);
      const fn = script[req.task];
      if (!fn) throw new Error(`unexpected task ${req.task}`);
      return fn(req);
    },
    async *stream() {},
  };
}

const ctxBase = {
  level: "class12" as const,
  meaning: "m",
  lessonTitle: "t",
  maxTokens: { repair: 100, review: 100 },
};

describe("generateValidated", () => {
  it("retries once with the validation error, then succeeds", async () => {
    let n = 0;
    const llm = fakeLlm({
      lesson: () => (n++ === 0 ? '{"title": 5}' : JSON.stringify(DEMO_PRODUCT_RULE)),
    });
    const out = await generateValidated(
      llm,
      { task: "lesson", role: "draft", instructions: "", prompt: "p", maxTokens: 10 },
      LessonDraftSchema,
    );
    expect(out.title).toBe(DEMO_PRODUCT_RULE.title);
    expect(llm.calls).toHaveLength(2);
    expect(llm.calls[1].prompt).toMatch(/rejected/);
  });

  it("throws after the second invalid reply", async () => {
    const llm = fakeLlm({ lesson: () => "not json" });
    await expect(
      generateValidated(
        llm,
        { task: "lesson", role: "draft", instructions: "", prompt: "p", maxTokens: 10 },
        LessonDraftSchema,
      ),
    ).rejects.toThrow();
  });
});

describe("repair loop", () => {
  const good = SceneSchema.parse(DEMO_PRODUCT_RULE.scenes[3]);
  const wrong = {
    ...good,
    math: [
      ...good.math.slice(0, 2),
      {
        display: "\\frac{d}{dx}(x^2\\sin x) = 2x\\cos x",
        check: "d/dx (x^2*sin(x)) = 2*x*cos(x)",
        type: "derivative" as const,
      },
    ],
  };

  it("sends the specific error back and accepts the fixed scene", async () => {
    const llm = fakeLlm({
      review: () => JSON.stringify({ pass: true, issues: [] }),
      repair: () => JSON.stringify(good),
    });
    const [scene] = await verifyScenes({ ...ctxBase, llm, subject: "math" }, [wrong], () => {});
    expect(scene.verification.badge).toBe("verified");
    expect(scene.verification.repairAttempts).toBe(1);
    const repairCall = llm.calls.find((c) => c.task === "repair")!;
    expect(repairCall.prompt).toMatch(/Math step 3/);
  });

  it("gives up after 2 attempts and shows the scene as unverified", async () => {
    const llm = fakeLlm({
      review: () => JSON.stringify({ pass: true, issues: [] }),
      repair: () => JSON.stringify(wrong),
    });
    const [scene] = await verifyScenes({ ...ctxBase, llm, subject: "math" }, [wrong], () => {});
    expect(scene.verification.badge).toBe("unverified");
    expect(scene.verification.repairAttempts).toBe(2);
    expect(scene.verification.steps[2].status).toBe("unverified");
    expect(scene.verification.steps[0].status).toBe("verified");
  });

  it("reviewer issues trigger a repair of that scene only", async () => {
    const concept = SceneSchema.parse(DEMO_PRODUCT_RULE.scenes[1]);
    const title = SceneSchema.parse(DEMO_PRODUCT_RULE.scenes[0]);
    let reviews = 0;
    const llm = fakeLlm({
      review: () =>
        JSON.stringify(
          reviews++ === 0
            ? {
                pass: false,
                issues: [{ sceneId: "s2", kind: "confusing-analogy", problem: "analogy unclear" }],
              }
            : { pass: true, issues: [] },
        ),
      repair: (req) => {
        expect(req.prompt).toMatch(/analogy unclear/);
        return JSON.stringify({ ...concept, narration: "Clearer narration." });
      },
    });
    const out = await verifyScenes(
      { ...ctxBase, llm, subject: "math" },
      [title, concept],
      () => {},
    );
    expect(out.map((s) => s.verification.badge)).toEqual(["reviewed", "reviewed"]);
    expect(out[1].narration).toBe("Clearer narration.");
    expect(llm.calls.filter((c) => c.task === "repair")).toHaveLength(1);
  });

  it("never labels scenes reviewed when the reviewer is unavailable", async () => {
    const llm = fakeLlm({ review: () => "garbage", repair: () => "garbage" });
    const [scene] = await verifyScenes(
      { ...ctxBase, llm, subject: "math" },
      [SceneSchema.parse(DEMO_PRODUCT_RULE.scenes[1])],
      () => {},
    );
    expect(scene.verification.badge).toBe("unverified");
  });

  it("units mismatch in physics is caught and repaired", async () => {
    const steps = SceneSchema.parse(DEMO_KINEMATICS.scenes[2]);
    const broken = {
      ...steps,
      math: [{ display: "v = u + a t^{2}", check: "v = u + a*t^2", type: "relation" as const }],
    };
    const llm = fakeLlm({
      review: () => '{"pass":true,"issues":[]}',
      repair: () => JSON.stringify(steps),
    });
    const [scene] = await verifyScenes(
      { ...ctxBase, llm, subject: "physics", units: DEMO_KINEMATICS.units },
      [broken],
      () => {},
    );
    const repairCall = llm.calls.find((c) => c.task === "repair")!;
    expect(repairCall.prompt).toMatch(/units mismatch/i);
    expect(scene.verification.badge).toBe("reviewed"); // relation (units-ok) + 2 verified steps
  });
});

describe("generateLesson (demo provider, seed doubts)", () => {
  async function run(doubt: string, meaning: string, store = memStore()) {
    const events: LessonEvent[] = [];
    await generateLesson(
      { doubt, meaning, topicKey: meaning, level: "class12", language: "en" },
      {
        llm: createDemoClient(),
        store,
        demo: true,
        maxTokens: { lesson: 1, repair: 1, review: 1 },
      },
      (e) => void events.push(e),
    );
    return { events, store };
  }

  it("derivative of x^2 sin x: every equation step verified, scenes streamed in order", async () => {
    const { events } = await run("derivative of x^2 sin x", "derivative of x^2 sin x");
    const scenes = events.filter((e) => e.type === "scene");
    expect(scenes.map((e) => (e.type === "scene" ? e.index : -1))).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7,
    ]);
    const steps = scenes
      .map((e) => (e.type === "scene" ? e.scene : null))
      .find((s) => s?.template === "equationSteps")!;
    expect(steps.verification.steps.every((s) => s.status === "verified")).toBe(true);
    expect(events.at(-1)).toMatchObject({ type: "done", cached: false });
  });

  it("why is v = u + at: physics lesson with a passing units check", async () => {
    const { events } = await run("why is v = u + at", "why is v = u + at");
    const meta = events.find((e) => e.type === "meta");
    expect(meta && meta.type === "meta" && meta.lesson.subject).toBe("physics");
    const all = events.flatMap((e) => (e.type === "scene" ? [e.scene] : []));
    const details = all.flatMap((s) => s.verification.steps.flatMap((st) => st.details)).join("\n");
    expect(details).toMatch(/units match/);
    expect(all.every((s) => s.verification.badge !== "unverified")).toBe(true);
  });

  it("second request for the same meaning is served from cache", async () => {
    const first = await run("derivative of x^2 sin x", "derivative of x^2 sin x");
    const again = await run("Derivative of x² sin x?", "derivative of x^2 sin x", first.store);
    expect(again.events.at(-1)).toMatchObject({ type: "done", cached: true });
  });
});

describe("cache and demo mode", () => {
  it("a lesson cached in demo mode is not reused once a real provider is configured", async () => {
    const store = memStore();
    const req = {
      doubt: "what is integration?",
      meaning: "what is integration",
      topicKey: "what is integration",
      level: "class12" as const,
      language: "en",
    };
    await generateLesson(
      req,
      {
        llm: createDemoClient(),
        store,
        demo: true,
        maxTokens: { lesson: 1, repair: 1, review: 1 },
      },
      () => {},
    );
    const real = fakeLlm({
      lesson: () => JSON.stringify({ ...DEMO_PRODUCT_RULE, title: "Real lesson" }),
      review: () => '{"pass":true,"issues":[]}',
    });
    const events: LessonEvent[] = [];
    await generateLesson(
      req,
      { llm: real, store, demo: false, maxTokens: { lesson: 1, repair: 1, review: 1 } },
      (e) => void events.push(e),
    );
    expect(events.at(-1)).toMatchObject({ type: "done", cached: false });
    const meta = events.find((e) => e.type === "meta");
    expect(meta && meta.type === "meta" && meta.lesson.title).toBe("Real lesson");
  });
});
