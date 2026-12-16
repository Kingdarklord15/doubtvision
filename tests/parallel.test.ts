import { describe, expect, it } from "vitest";
import { checkSceneLocal } from "@/lib/checkers";
import { demoReply } from "@/lib/llm/demo";
import { DEMO_KINEMATICS, DEMO_PRODUCT_RULE } from "@/lib/llm/demo-lessons";
import type { LlmClient, LlmRequest } from "@/lib/llm/types";
import { generateLesson } from "@/lib/pipeline/lesson";
import { createLimiter } from "@/lib/pipeline/limiter";
import { createOrderedEmitter } from "@/lib/pipeline/ordered";
import { verifySceneSolo } from "@/lib/pipeline/verify";
import type { LessonEvent } from "@/lib/schema/events";
import { SceneSchema, type Lesson } from "@/lib/schema/lesson";
import type { Store } from "@/lib/storage";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const store = (): Store => {
  const m = new Map<string, Lesson>();
  return { kind: "memory", getLesson: async (id) => m.get(id) ?? null, saveLesson: async (l) => void m.set(l.id, l), saveReport: async () => {}, saveChat: async () => {} };
};
const stubId = (req: LlmRequest) => (req.demoInput as { stub?: { id: string } })?.stub?.id ?? "";

/** Demo answers for plan/scene/review, with a per-scene delay and a call log. */
function scriptedLlm(opts: { sceneDelay?: (id: string) => number; planDelay?: number; review?: (req: LlmRequest) => string } = {}) {
  const log: string[] = [];
  const llm: LlmClient = {
    name: "scripted",
    async generate(req) {
      const id = req.task === "scene" ? stubId(req) : "";
      log.push(`${req.task}${id ? `:${id}` : ""}:start`);
      if (req.task === "scene") await sleep(opts.sceneDelay?.(id) ?? 0);
      if (req.task === "plan") await sleep(opts.planDelay ?? 0);
      const out = req.task === "review" && opts.review ? opts.review(req) : demoReply(req);
      log.push(`${req.task}${id ? `:${id}` : ""}:end`);
      return out;
    },
    async *stream() {
      throw new Error("not used");
    },
  };
  return { llm, log };
}

const ctxBase = { level: "class12" as const, meaning: "m", lessonTitle: "t", maxTokens: { repair: 100, review: 100 } };

describe("per-scene pipeline", () => {
  it("emits scenes strictly in order even when later scenes finish first", async () => {
    // s2 is by far the slowest to write; s3..s8 finish long before it.
    const { llm, log } = scriptedLlm({ sceneDelay: (id) => (id === "s2" ? 120 : id === "s1" ? 0 : 5) });
    const events: LessonEvent[] = [];
    const at = (x: string) => log.indexOf(x);
    await generateLesson(
      { doubt: "derivative of x^2 sin x", meaning: "derivative of x^2 sin x", topicKey: "k1", level: "class12", language: "en" },
      { llm, store: store(), demo: true, maxTokens: { lesson: 1, repair: 1, review: 1 }, concurrency: 8 },
      (e) => {
        events.push(e);
        if (e.type === "scene") log.push(`emit:${e.scene.id}`);
      },
    );
    const scenes = events.flatMap((e) => (e.type === "scene" ? [e] : []));
    expect(scenes.map((e) => e.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(scenes.map((e) => e.scene.id)).toEqual(DEMO_PRODUCT_RULE.scenes.map((s) => s.id));
    // Out-of-order completion really happened: s3 was written before s2 …
    expect(at("scene:s3:end")).toBeLessThan(at("scene:s2:end"));
    // … but s3 was emitted only after s2.
    expect(at("emit:s3")).toBeGreaterThan(at("emit:s2"));
    // Scene 1 was emitted (could start playing) before the slow scene 2 had been written.
    expect(at("emit:s1")).toBeLessThan(at("scene:s2:end"));
    // Scene 1 is only emitted after its own review finished.
    expect(at("review:end")).toBeGreaterThanOrEqual(0);
    expect(at("emit:s1")).toBeGreaterThan(at("review:end"));
    expect(scenes.every((e) => e.scene.verification.badge !== "unverified")).toBe(true);
    expect(events.at(-1)).toMatchObject({ type: "done", sceneCount: 8 });
  });

  it("starts scene 1 in parallel with the plan and reviews every scene once", async () => {
    const { llm, log } = scriptedLlm({ planDelay: 30 });
    await generateLesson(
      { doubt: "why is v = u + at", meaning: "why is v = u + at", topicKey: "k2", level: "class12", language: "en" },
      { llm, store: store(), demo: true, maxTokens: { lesson: 1, repair: 1, review: 1 } },
      () => {},
    );
    expect(log.indexOf("scene:s1:start")).toBeLessThan(log.indexOf("plan:end"));
    expect(log.filter((x) => x === "review:start")).toHaveLength(DEMO_KINEMATICS.scenes.length);
  });

  it("runs deterministic checks before the reviewer and repairs a broken scene without reviewing it first", async () => {
    const good = SceneSchema.parse(DEMO_PRODUCT_RULE.scenes[3]);
    const wrong = {
      ...good,
      math: [...good.math.slice(0, 2), { display: "\\frac{d}{dx}(x^2\\sin x) = 2x\\cos x", check: "d/dx (x^2*sin(x)) = 2*x*cos(x)", type: "derivative" as const }],
    };
    const calls: string[] = [];
    const llm: LlmClient = {
      name: "f",
      async generate(req) {
        calls.push(req.task);
        if (req.task === "repair") return JSON.stringify(good);
        return '{"pass":true,"issues":[]}';
      },
      async *stream() {},
    };
    const v = await verifySceneSolo({ ...ctxBase, llm, subject: "math" }, wrong, { outline: "o", index: 3 });
    expect(calls).toEqual(["repair", "review"]);
    expect(v.verification.badge).toBe("verified");
  });

  it("a reviewer that cannot run never produces a reviewed/verified badge", async () => {
    const llm: LlmClient = { name: "f", generate: async () => "garbage", async *stream() {} };
    const v = await verifySceneSolo({ ...ctxBase, llm, subject: "math" }, SceneSchema.parse(DEMO_PRODUCT_RULE.scenes[3]), { outline: "o", index: 1 });
    expect(v.verification.badge).toBe("unverified");
    expect(v.verification.issues.join(" ")).toMatch(/reviewer could not check/);
  });
});

describe("plan failure after scene 1 is already playing", () => {
  it("keeps scene 1 and writes the rest with the single-call fallback, still in order", async () => {
    const calls: string[] = [];
    const llm: LlmClient = {
      name: "f",
      async generate(req) {
        calls.push(req.task);
        if (req.task === "plan") {
          await sleep(40); // scene 1 is checked, reviewed and emitted before the plan fails
          throw new Error("plan service down");
        }
        return demoReply(req);
      },
      async *stream() {},
    };
    const events: LessonEvent[] = [];
    await generateLesson(
      { doubt: "derivative of x^2 sin x", meaning: "derivative of x^2 sin x", topicKey: "pf", level: "class12", language: "en" },
      { llm, store: store(), demo: true, maxTokens: { lesson: 1, repair: 1, review: 1 } },
      (e) => void events.push(e),
    );
    const scenes = events.flatMap((e) => (e.type === "scene" ? [e] : []));
    expect(scenes.map((e) => e.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(scenes[0].scene.template).toBe("title");
    expect(scenes.filter((e) => e.scene.template === "title")).toHaveLength(1); // fallback's own title dropped
    expect(calls).toContain("lesson");
    expect(new Set(scenes.map((e) => e.scene.id)).size).toBe(8);
    expect(events.at(-1)).toMatchObject({ type: "done", sceneCount: 8 });
  });
});

describe("checker time cap", () => {
  const steps = SceneSchema.parse(DEMO_PRODUCT_RULE.scenes[3]);

  it("marks steps '⚠ unverified: check timed out' instead of hanging", () => {
    const r = checkSceneLocal(steps, { subject: "math" }, { timeLimitMs: 0 });
    expect(r.timedOut).toBe(true);
    expect(r.steps.every((s) => s.status === "unverified")).toBe(true);
    expect(r.errors[0]).toMatch(/check timed out/);
    // Without a cap the same scene verifies.
    expect(checkSceneLocal(steps, { subject: "math" }).steps.every((s) => s.status === "verified")).toBe(true);
  });

  it("a timed-out scene is shown unverified with the reason, and is not sent to repair or review", async () => {
    const calls: string[] = [];
    const llm: LlmClient = {
      name: "f",
      async generate(req) {
        calls.push(req.task);
        return '{"pass":true,"issues":[]}';
      },
      async *stream() {},
    };
    const v = await verifySceneSolo({ ...ctxBase, llm, subject: "math" }, steps, { outline: "o", index: 2, checkTimeLimitMs: 0 });
    expect(v.verification.badge).toBe("unverified");
    expect(v.verification.issues.join("\n")).toMatch(/check timed out/);
    expect(calls).toEqual([]);
  });
});

describe("limiter and ordered emitter", () => {
  it("runs at most N jobs, earlier scenes first; scene 1 (priority 0) is never queued", async () => {
    const run = createLimiter(2);
    const order: number[] = [];
    const job = (p: number, ms: number) => run(async () => (order.push(p), await sleep(ms), p), p);
    const all = [job(5, 20), job(4, 20), job(7, 1), job(3, 1), job(2, 1)];
    expect(run.active()).toBe(2);
    const zero = run(async () => (order.push(0), 0), 0); // bypasses the queue
    await Promise.all([...all, zero]);
    expect([...order.slice(0, 3)].sort()).toEqual([0, 4, 5]);
    expect(order.slice(3)).toEqual([2, 3, 7]);
  });

  it("skips scenes that could not be written and keeps indices contiguous", async () => {
    const out: [number, string][] = [];
    const em = createOrderedEmitter<string>((i, v) => void out.push([i, v]));
    em.settle(2, "c");
    em.settle(1, null);
    expect(out).toEqual([]);
    await em.settle(0, "a");
    expect(out).toEqual([
      [0, "a"],
      [1, "c"],
    ]);
  });
});
