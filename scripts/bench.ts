/**
 * npm run bench — time clarify + lesson generation for 8 typical doubts.
 *
 *   npm run bench                 # real provider if an API key is set, else demo
 *   npm run bench -- --mode sim   # simulated provider (see below)
 *   npm run bench -- --mode demo  # offline demo provider
 *   npm run bench -- --json out.json
 *
 * Modes
 *   real  Your configured provider/models (.env.local). The only mode whose numbers
 *         describe real latency and cost.
 *   demo  The offline demo provider (fixed ~250 ms per call, canned lessons).
 *   sim   Canned demo output, but every call waits like a model would:
 *         time-to-first-token + output tokens / tokens-per-second (tunable with
 *         SIM_TTFT_MS, SIM_TPS, SIM_REVIEW_TTFT_MS, SIM_REVIEW_TPS). Prompt caching is
 *         modelled OpenAI/Anthropic-style: a static system prompt of ≥ 1024 tokens counts
 *         as cached input once an EARLIER call with the same prefix has started answering
 *         (calls fired at the same moment all miss). SIM_CACHE=0 turns it off.
 *         Use it to compare pipeline shapes, not to predict real numbers.
 *
 * Every doubt runs twice: once on an empty cache ("uncached") and once more
 * against the same store ("cached"). TTFS = start of clarify → first scene emitted.
 * Cost uses BENCH_PRICE_IN / BENCH_PRICE_OUT / BENCH_PRICE_CACHED (USD per 1M tokens).
 */
import { writeFileSync } from "node:fs";
import { getConfig } from "@/lib/config";
import { createDemoClient, demoReply } from "@/lib/llm/demo";
import { getLlm } from "@/lib/llm";
import { estimateTokens, type LlmClient, type LlmRequest } from "@/lib/llm/types";
import { runClarify, topicKeyFor } from "@/lib/pipeline/clarify";
import { generateLesson } from "@/lib/pipeline/lesson";
import { makePlan } from "@/lib/pipeline/plan";
import { Timing, timedLlm, type TimingSummary } from "@/lib/pipeline/timing";
import type { LessonEvent } from "@/lib/schema/events";
import type { Lesson, Level } from "@/lib/schema/lesson";
import type { Store } from "@/lib/storage";

export const BENCH_DOUBTS: { doubt: string; level: Level }[] = [
  // The three seed doubts from the README
  { doubt: "explain derivation", level: "class12" },
  { doubt: "derivative of x^2 sin x", level: "class12" },
  { doubt: "why is v = u + at", level: "class10" },
  // Five typical doubts
  { doubt: "what is projectile motion", level: "class12" },
  { doubt: "integration by parts", level: "class12" },
  { doubt: "Newton's second law", level: "class10" },
  { doubt: "derivative of sin x from first principles", level: "class12" },
  { doubt: "how to solve a quadratic equation", level: "class10" },
];

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const num = (name: string, d: number) => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : d;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function memStore(): Store {
  const lessons = new Map<string, Lesson>();
  const scenes = new Map<string, unknown>();
  const aliases = new Map<string, string>();
  return {
    kind: "memory",
    getLesson: async (id) => lessons.get(id) ?? null,
    saveLesson: async (l) => void lessons.set(l.id, l),
    saveReport: async () => {},
    saveChat: async () => {},
    // Optional extras used by later pipeline versions (scene cache, doubt aliases).
    ...({
      getScene: async (k: string) => scenes.get(k) ?? null,
      saveScene: async (k: string, v: unknown) => void scenes.set(k, v),
      getAlias: async (k: string) => aliases.get(k) ?? null,
      saveAlias: async (k: string, v: string) => void aliases.set(k, v),
    } as object),
  } as Store;
}

/** Canned demo output delivered at model-like speed. */
export function simClient(): LlmClient {
  const draft = { ttft: num("SIM_TTFT_MS", 700), tps: num("SIM_TPS", 120) };
  const review = { ttft: num("SIM_REVIEW_TTFT_MS", 900), tps: num("SIM_REVIEW_TPS", 80) };
  const speed = (req: LlmRequest) => (req.role === "review" ? review : draft);
  const cacheOn = process.env.SIM_CACHE !== "0";
  const warm = new Set<string>(); // static prefixes some earlier call has already cached
  const cachedFor = (req: LlmRequest) => {
    const t = estimateTokens(req.instructions);
    return cacheOn && t >= 1024 && warm.has(req.instructions) ? t : 0;
  };
  const usage = (req: LlmRequest, text: string, cached: number) =>
    req.onUsage?.({
      model: `sim-${req.role}`,
      inputTokens: estimateTokens(req.instructions + (req.prompt ?? "")),
      outputTokens: estimateTokens(text),
      cachedInputTokens: cached,
      estimated: true,
    });
  const abortable = (ms: number, signal?: AbortSignal) =>
    new Promise<void>((res, rej) => {
      if (signal?.aborted) return rej(new Error("aborted"));
      const t = setTimeout(res, ms);
      signal?.addEventListener("abort", () => (clearTimeout(t), rej(new Error("aborted"))), { once: true });
    });
  return {
    name: "sim",
    modelFor: (role) => `sim-${role}`,
    async generate(req) {
      const text = demoReply(req);
      const s = speed(req);
      const cached = cachedFor(req);
      await abortable(s.ttft, req.signal);
      warm.add(req.instructions);
      await abortable((estimateTokens(text) / s.tps) * 1000, req.signal);
      usage(req, text, cached);
      return text;
    },
    async *stream(req) {
      const text = demoReply(req);
      const s = speed(req);
      const cached = cachedFor(req);
      await abortable(s.ttft, req.signal);
      warm.add(req.instructions);
      const step = 40; // ~10 tokens per chunk
      for (let i = 0; i < text.length; i += step) {
        await abortable((estimateTokens(text.slice(i, i + step)) / s.tps) * 1000, req.signal);
        yield text.slice(i, i + step);
      }
      usage(req, text, cached);
    },
  };
}

interface RunResult {
  ttfsMs: number | null;
  totalMs: number;
  clarifyMs: number;
  scenes: number;
  unverified: number;
  summary: TimingSummary;
}

async function runOnce(llm: LlmClient, store: Store, doubt: string, level: Level, demo: boolean): Promise<RunResult> {
  const cfg = getConfig();
  const timing = new Timing();
  const tl = timedLlm(llm, timing);
  // Clarify the way the home page does (later versions may skip the LLM here).
  const c0 = performance.now();
  const outcome = await runClarify(
    { doubt, history: [], level, language: "en" },
    {
      llm: tl,
      maxTokens: cfg.maxTokens.clarify,
      store,
      demo,
      speculatePlan: (signal) => makePlan({ doubt, meaning: doubt, level, language: "en" }, tl, cfg.maxTokens.plan, signal),
    },
  );
  const clarify = outcome.result;
  const clarifyMs = performance.now() - c0;
  // Ambiguous: behave like "Skip" (most likely meaning).
  const meaning = clarify.mostLikely;
  const events: LessonEvent[] = [];
  await generateLesson(
    { doubt, meaning, topicKey: topicKeyFor(clarify), level, language: "en" },
    { llm, store, demo, maxTokens: cfg.maxTokens, timing, plan: outcome.speculative ?? null },
    (e) => void events.push(e),
  );
  timing.end();
  const scenes = events.flatMap((e) => (e.type === "scene" ? [e.scene] : []));
  const err = events.find((e) => e.type === "error");
  if (err) throw new Error(`lesson error: ${JSON.stringify(err)}`);
  const s = timing.summary();
  return {
    ttfsMs: s.ttfsMs,
    totalMs: s.totalMs,
    clarifyMs,
    scenes: scenes.length,
    unverified: scenes.filter((x) => x.verification.badge === "unverified").length,
    summary: s,
  };
}

const fmt = (ms: number | null) =>
  ms === null || Number.isNaN(ms) ? "–" : ms < 1 ? "<1 ms" : ms >= 10000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`;

async function main() {
  const cfg = getConfig();
  const requested = arg("mode") ?? "auto";
  const mode = requested === "auto" ? (cfg.provider === "demo" ? "demo" : "real") : requested;
  let llm: LlmClient;
  if (mode === "real") {
    if (cfg.provider === "demo") throw new Error("--mode real needs an API key in .env.local");
    llm = getLlm();
  } else if (mode === "sim") llm = simClient();
  else llm = createDemoClient();
  const demo = mode !== "real";

  const priceIn = num("BENCH_PRICE_IN", 0.25);
  const priceOut = num("BENCH_PRICE_OUT", 2);
  const priceCached = num("BENCH_PRICE_CACHED", priceIn / 10);
  const cost = (s: TimingSummary) =>
    ((s.inputTokens - s.cachedInputTokens) * priceIn + s.cachedInputTokens * priceCached + s.outputTokens * priceOut) / 1e6;

  const label = mode === "real" ? `${cfg.provider} (draft ${cfg.models.draft}, review ${cfg.models.review})` : mode;
  console.log(`\nDoubtVision bench — mode: ${label}${demo ? "  [tokens are estimates]" : ""}\n`);
  const rows: string[] = [];
  const results: Record<string, { uncached: RunResult; cached: RunResult }> = {};
  for (const { doubt, level } of BENCH_DOUBTS) {
    const store = memStore();
    const uncached = await runOnce(llm, store, doubt, level, demo);
    const cached = await runOnce(llm, store, doubt, level, demo);
    results[doubt] = { uncached, cached };
    const u = uncached.summary;
    rows.push(
      `| ${doubt} | ${fmt(uncached.clarifyMs)} | ${fmt(uncached.ttfsMs)} | ${fmt(uncached.totalMs)} | ${u.llmCalls} | ${u.inputTokens} | ${u.outputTokens} | ${u.cachedInputTokens} | $${cost(u).toFixed(4)} | ${uncached.scenes} (${uncached.unverified} ⚠) | ${fmt(cached.ttfsMs)} |`,
    );
    if (mode === "real") await sleep(500);
  }
  const all = Object.values(results);
  const median = (xs: number[]) => {
    const s = [...xs].sort((a, b) => a - b);
    return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
  };
  const ttfs = all.map((r) => r.uncached.ttfsMs ?? NaN);
  const total = all.map((r) => r.uncached.totalMs);
  const cachedTtfs = all.map((r) => r.cached.ttfsMs ?? NaN);
  const tokIn = all.reduce((a, r) => a + r.uncached.summary.inputTokens, 0) / all.length;
  const tokOut = all.reduce((a, r) => a + r.uncached.summary.outputTokens, 0) / all.length;
  const avgCost = all.reduce((a, r) => a + cost(r.uncached.summary), 0) / all.length;

  console.log("| Doubt | Clarify | TTFS | Total | LLM calls | In tok | Out tok | Cached in | Est. cost | Scenes | TTFS (cached) |");
  console.log("|---|---|---|---|---|---|---|---|---|---|---|");
  for (const r of rows) console.log(r);
  console.log(
    `| **median / mean** | | **${fmt(median(ttfs))}** | **${fmt(median(total))}** | | ${Math.round(tokIn)} | ${Math.round(tokOut)} | | $${avgCost.toFixed(4)} | | **${fmt(median(cachedTtfs))}** |`,
  );
  console.log(`\nCost assumes $${priceIn}/1M input, $${priceOut}/1M output, $${priceCached}/1M cached input (set BENCH_PRICE_*).`);

  const out = arg("json");
  if (out) {
    writeFileSync(out, JSON.stringify({ mode: label, at: new Date().toISOString(), results }, null, 2));
    console.log(`Wrote ${out}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
