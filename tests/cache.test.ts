import { describe, expect, it } from "vitest";
import { lessonKey, normaliseTopic } from "@/lib/cache-key";
import { demoReply } from "@/lib/llm/demo";
import type { LlmClient } from "@/lib/llm/types";
import { generateLesson } from "@/lib/pipeline/lesson";
import type { LessonEvent } from "@/lib/schema/events";
import type { Lesson, VerifiedScene } from "@/lib/schema/lesson";
import type { Store } from "@/lib/storage";

function memStore() {
  const lessons = new Map<string, Lesson>();
  const scenes = new Map<string, VerifiedScene>();
  const store: Store = {
    kind: "memory",
    getLesson: async (id) => lessons.get(id) ?? null,
    saveLesson: async (l) => void lessons.set(l.id, l),
    saveReport: async () => {},
    saveChat: async () => {},
    getScene: async (k) => scenes.get(k) ?? null,
    saveScene: async (k, s) => void scenes.set(k, s),
  };
  return { store, scenes, lessons };
}

function countingLlm() {
  const calls: string[] = [];
  const llm: LlmClient = {
    name: "c",
    async generate(req) {
      calls.push(req.task);
      return demoReply(req);
    },
    async *stream() {},
  };
  return { llm, calls };
}

async function run(store: Store, llm: LlmClient, topicKey: string) {
  const events: LessonEvent[] = [];
  await generateLesson(
    { doubt: "derivative of x^2 sin x", meaning: "derivative of x^2 sin x", topicKey, level: "class12", language: "en" },
    { llm, store, demo: true, maxTokens: { lesson: 1, repair: 1, review: 1 } },
    (e) => void events.push(e),
  );
  return events.flatMap((e) => (e.type === "scene" ? [e.scene] : []));
}

describe("scene-level cache", () => {
  it("reuses fully verified scenes when the same outline stubs come up again", async () => {
    const { store, scenes } = memStore();
    const first = countingLlm();
    const a = await run(store, first.llm, "first key");
    expect(scenes.size).toBe(a.length); // every scene verified → cached
    // A different lesson key (so the whole-lesson cache misses), same plan → same stubs.
    const second = countingLlm();
    const b = await run(store, second.llm, "another key");
    expect(second.calls).toEqual(["plan"]); // no scene drafts, no reviews
    expect(b.map((s) => s.id)).toEqual(a.map((s) => s.id));
    expect(b.map((s) => s.verification.badge)).toEqual(a.map((s) => s.verification.badge));
  });

  it("re-runs the deterministic checks before reusing a scene, and rewrites it if they fail", async () => {
    const { store, scenes } = memStore();
    await run(store, countingLlm().llm, "k1");
    // Corrupt the cached equation-steps scene: its last step is now false.
    for (const [k, s] of scenes) {
      if (s.template === "equationSteps") {
        scenes.set(k, { ...s, math: [...s.math.slice(0, 2), { ...s.math[2], check: "d/dx (x^2*sin(x)) = 2*x*cos(x)" }] });
      }
    }
    const again = countingLlm();
    const b = await run(store, again.llm, "k2");
    expect(again.calls.filter((c) => c === "scene")).toHaveLength(1); // only the corrupted one is rewritten
    const steps = b.find((s) => s.template === "equationSteps")!;
    expect(steps.verification.steps.every((s) => s.status === "verified")).toBe(true);
  });
});

describe("doubt normalisation (similar-doubt cache)", () => {
  it.each([
    ["Derivative of x² sin x?", "derivative of x^2 sin x"],
    ["derivative of x^2 sinx", "derivative of x^2 sin(x)"],
    ["Derivative of x^2 * sin(x)", "derivative of x^2 sin x"],
    ["Why is v=u+at?", "why is v = u + at"],
    ["please explain me the derivative of sin(x)", "derivative of sin x"],
    ["2*x + 3 = 7", "2x + 3 = 7"],
  ])("%s ≡ %s", (a, b) => {
    expect(normaliseTopic(a)).toBe(normaliseTopic(b));
    expect(lessonKey(a, "class12", "en")).toBe(lessonKey(b, "class12", "en"));
  });

  it("keeps genuinely different doubts apart", () => {
    expect(normaliseTopic("derivative of x^2 sin x")).not.toBe(normaliseTopic("derivative of x^2 cos x"));
    expect(normaliseTopic("x^2 sin x")).not.toBe(normaliseTopic("x2 sin x"));
    expect(lessonKey("v = u + at", "class10", "en")).not.toBe(lessonKey("v = u + at", "class12", "en"));
  });
});
