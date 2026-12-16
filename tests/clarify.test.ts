import { describe, expect, it } from "vitest";
import { demoReply } from "@/lib/llm/demo";
import type { LlmClient, LlmRequest } from "@/lib/llm/types";
import { runClarify, topicKeyFor } from "@/lib/pipeline/clarify";
import { generateLesson } from "@/lib/pipeline/lesson";
import { quickClarify } from "@/lib/pipeline/quick-clarify";
import { hasSpeculativePlan, speculativeKey, takeSpeculativePlan } from "@/lib/pipeline/speculative";
import type { Lesson, LessonPlan } from "@/lib/schema/lesson";
import type { DoubtAlias, Store } from "@/lib/storage";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function memStore(): Store {
  const lessons = new Map<string, Lesson>();
  const aliases = new Map<string, DoubtAlias>();
  return {
    kind: "memory",
    getLesson: async (id) => lessons.get(id) ?? null,
    saveLesson: async (l) => void lessons.set(l.id, l),
    saveReport: async () => {},
    saveChat: async () => {},
    getAlias: async (k) => aliases.get(k) ?? null,
    saveAlias: async (k, a) => void aliases.set(k, a),
  };
}

/** Demo answers, but records calls; clarify can be overridden. */
function llmWith(clarify?: (req: LlmRequest) => Promise<string> | string) {
  const calls: string[] = [];
  const llm: LlmClient = {
    name: "t",
    async generate(req) {
      calls.push(req.task);
      if (req.task === "clarify" && clarify) return clarify(req);
      return demoReply(req);
    },
    async *stream() {},
  };
  return { llm, calls };
}

describe("clarify shortcut (no LLM call)", () => {
  it.each([
    "derivative of x^2 sin x",
    "why is v = u + at",
    "d/dx of sinx",
    "solve 2x + 3 = 7",
    "integrate x² dx",
    "Newton's second law",
    "integration by parts",
    "what is projectile motion",
    "quadratic formula",
    "how to solve a quadratic equation",
  ])("%s → clear", async (doubt) => {
    const { llm, calls } = llmWith(() => {
      throw new Error("clarify model must not be called");
    });
    const out = await runClarify({ doubt, history: [], level: "class12" }, { llm, maxTokens: 100 });
    expect(out.source).toBe("shortcut");
    expect(out.result.status).toBe("clear");
    expect(calls).toEqual([]);
  });

  it("still asks the model about vague doubts", () => {
    expect(quickClarify("explain derivation")).toBeNull();
    expect(quickClarify("difference between speed and velocity")).toBeNull();
  });

  it("picks physics vs maths sensibly", () => {
    expect(quickClarify("why is v = u + at")?.subject).toBe("physics");
    expect(quickClarify("Newton's second law")?.subject).toBe("physics");
    expect(quickClarify("derivative of x^2 sin x")?.subject).toBe("math");
  });
});

describe("clarify cache shortcut", () => {
  it("a doubt judged clear before, whose lesson is cached and fully checked, skips the model", async () => {
    const store = memStore();
    const doubt = "what is a vector";
    const first = llmWith(() => JSON.stringify({ status: "clear", mostLikely: "Vectors in physics", options: [], subject: "physics", canonicalTopic: "vectors" }));
    const a = await runClarify({ doubt, history: [], level: "class12" }, { llm: first.llm, maxTokens: 100, store, demo: true });
    expect(a.source).toBe("llm");
    // No cached lesson yet → still asks the model.
    const second = llmWith(() => JSON.stringify(a.result));
    expect((await runClarify({ doubt, history: [], level: "class12" }, { llm: second.llm, maxTokens: 100, store, demo: true })).source).toBe("llm");
    // Generate + cache the lesson, then the same doubt is clear without a call.
    await generateLesson(
      { doubt, meaning: a.result.mostLikely, topicKey: topicKeyFor(a.result), level: "class12", language: "en" },
      { llm: llmWith().llm, store, demo: true, maxTokens: { lesson: 1, repair: 1, review: 1 } },
      () => {},
    );
    const third = llmWith(() => {
      throw new Error("must not be called");
    });
    const c = await runClarify({ doubt: "What is a vector?", history: [], level: "class12" }, { llm: third.llm, maxTokens: 100, store, demo: true });
    expect(c.source).toBe("cache");
    expect(c.result.mostLikely).toBe("Vectors in physics");
    expect(third.calls).toEqual([]);
  });

  it("verdicts that depended on session history are not remembered", async () => {
    const store = memStore();
    const { llm } = llmWith();
    await runClarify({ doubt: "explain derivation", history: ["derivative of x^2"], level: "class12" }, { llm, maxTokens: 100, store, demo: true });
    expect(await store.getAlias!("anything")).toBeNull();
    const again = llmWith();
    const r = await runClarify({ doubt: "explain derivation", history: [], level: "class12" }, { llm: again.llm, maxTokens: 100, store, demo: true });
    expect(r.result.status).toBe("ambiguous");
    expect(again.calls).toEqual(["clarify"]);
  });
});

describe("speculative plan", () => {
  it("is started while clarify runs and cancelled (aborted) when the doubt is ambiguous", async () => {
    let aborted = false;
    let started = false;
    const { llm } = llmWith(async (req) => {
      await sleep(30);
      return demoReply(req); // "explain derivation" → ambiguous
    });
    const out = await runClarify(
      { doubt: "explain derivation", history: [], level: "class12" },
      {
        llm,
        maxTokens: 100,
        speculatePlan: (signal) =>
          new Promise<LessonPlan>((_, reject) => {
            started = true;
            signal.addEventListener("abort", () => ((aborted = true), reject(new Error("aborted"))));
          }),
      },
    );
    expect(out.result.status).toBe("ambiguous");
    expect(started).toBe(true);
    expect(aborted).toBe(true);
    expect(out.speculative).toBeUndefined();
    expect(takeSpeculativePlan(speculativeKey("explain derivation", "class12", "en"))).toBeNull();
  });

  it("is kept when the doubt is clear, and the lesson uses it instead of planning again", async () => {
    const doubt = "tell me about vectors";
    const plan = JSON.parse(demoReply({ task: "plan", role: "draft", instructions: "", maxTokens: 1, demoInput: { doubt, meaning: doubt, level: "class12" } })) as LessonPlan;
    const { llm } = llmWith(() => JSON.stringify({ status: "clear", mostLikely: "Vectors", options: [], subject: "math", canonicalTopic: "vectors" }));
    const out = await runClarify({ doubt, history: [], level: "class12" }, { llm, maxTokens: 100, speculatePlan: async () => plan });
    expect(out.result.status).toBe("clear");
    const key = speculativeKey(doubt, "class12", "en");
    expect(hasSpeculativePlan(key)).toBe(true);
    const handed = takeSpeculativePlan(key);
    expect(handed).not.toBeNull();

    const lessonLlm = llmWith();
    await generateLesson(
      { doubt, meaning: "Vectors", topicKey: "vectors", level: "class12", language: "en" },
      { llm: lessonLlm.llm, store: memStore(), demo: true, maxTokens: { lesson: 1, repair: 1, review: 1 }, plan: handed },
      () => {},
    );
    expect(lessonLlm.calls).not.toContain("plan");
    expect(lessonLlm.calls).toContain("scene");
  });
});
