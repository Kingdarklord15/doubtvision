/**
 * Lesson generation.
 *
 * Main path (plannedLesson):
 *   cache → in parallel: { plan (small outline) , draft scene 1 (title) }
 *         → draft scenes 2..N in parallel (concurrency-limited, earlier scenes first)
 *         → each scene is verified on its own → emitted strictly in order.
 *
 * Fallbacks, used only if the plan call fails:
 *   streamLesson   one streamed call writes the whole lesson; scenes are reviewed
 *                  in 3 batches ([1], [2–3], [rest]).
 *   blockingLesson one non-streamed call with a Zod retry.
 */
import { lessonKey } from "@/lib/cache-key";
import { extractJson, generateValidated, type LlmClient } from "@/lib/llm";
import { formatZodError } from "@/lib/llm/json";
import { LESSON_SYSTEM, lessonPrompt } from "@/lib/prompts/lesson";
import type { LessonEvent } from "@/lib/schema/events";
import {
  LessonDraftSchema,
  LessonHeaderSchema,
  PracticeSchema,
  SceneSchema,
  type Lesson,
  type LessonPlan,
  type Level,
  type SceneStub,
  type Scene,
  type VerifiedScene,
} from "@/lib/schema/lesson";
import type { Store } from "@/lib/storage";
import { isServableLesson } from "./cache";
import { concurrencyFromEnv, createLimiter } from "./limiter";
import { createOrderedEmitter } from "./ordered";
import { DEFAULT_MAX_TOKENS_PLAN, DEFAULT_MAX_TOKENS_SCENE, draftScene, makePlan, outlineOf, titleStub } from "./plan";
import { createLessonStreamParser } from "./stream-parser";
import { timedLlm, type Timing } from "./timing";
import { checkTimeLimitMs } from "@/lib/checkers/deadline";
import { outlineText } from "@/lib/prompts/scene";
import { sceneCacheKey } from "./scene-cache";
import { preloadCheckers, repairScene, reuseCachedScene, runReviewer, verifyScene, verifyScenes, verifySceneSolo, type VerifyContext } from "./verify";

export interface LessonRequest {
  doubt: string;
  meaning: string;
  /** Stable topic for caching (clarify's canonicalTopic + meaning). */
  topicKey: string;
  level: Level;
  language: string;
}

export interface LessonDeps {
  llm: LlmClient;
  store: Store;
  demo: boolean;
  maxTokens: { lesson: number; repair: number; review: number; plan?: number; scene?: number };
  /** A plan already in flight (speculative plan started during clarify). null result = plan afresh. */
  plan?: Promise<LessonPlan | null> | null;
  /** Max parallel LLM calls per lesson (scene 1 is never throttled). Default: LESSON_CONCURRENCY or 4. */
  concurrency?: number;
  /**
   * Called once per scene as soon as its content is final (verified), before it
   * is emitted in order — e.g. to start generating its TTS audio early.
   */
  onSceneReady?: (scene: VerifiedScene, index: number) => void;
  /** Optional per-request timing (spans for every stage + token usage). */
  timing?: Timing;
}

type Emit = (e: LessonEvent) => void | Promise<void>;

/** After which scene counts a review group closes (1 → scene 1 alone, 3 → scenes 2–3). */
const GROUP_BOUNDARIES = new Set([1, 3]);
const MAX_SCENES = 8;

const FALLBACK_PRACTICE = {
  question: "Explain this idea in your own words, then try one example yourself.",
  answer: "Compare your explanation with the recap scene. Ask the tutor if any step is unclear.",
};

export async function generateLesson(req: LessonRequest, deps: LessonDeps, emitRaw: Emit) {
  const timing = deps.timing;
  if (timing) deps = { ...deps, llm: timedLlm(deps.llm, timing) };
  const ready = new Set<VerifiedScene>();
  const sceneReady = (scene: VerifiedScene, index: number) => {
    if (ready.has(scene) || !deps.onSceneReady) return;
    ready.add(scene);
    try {
      deps.onSceneReady(scene, index);
    } catch (e) {
      console.error("[lesson] onSceneReady failed:", (e as Error).message);
    }
  };
  deps = { ...deps, onSceneReady: sceneReady };
  const emit: Emit = (e) => {
    if (e.type === "scene") {
      if (e.index === 0) timing?.mark("firstScene");
      sceneReady(e.scene, e.index); // paths that don't report earlier (cache, fallbacks)
    }
    return emitRaw(e);
  };
  const id = lessonKey(req.topicKey || req.meaning, req.level, req.language);

  const cached = await deps.store.getLesson(id).catch(() => null);
  // Serve from cache only when fully checked, and never across demo/real mode.
  if (isServableLesson(cached, deps.demo)) {
    await emit({ type: "status", stage: "cache", message: "Found a ready lesson" });
    const { scenes, ...meta } = cached;
    await emit({ type: "meta", lesson: meta, sceneCount: scenes.length });
    for (let i = 0; i < scenes.length; i++) await emit({ type: "scene", index: i, scene: scenes[i] });
    await emit({ type: "done", lessonId: id, cached: true, sceneCount: scenes.length });
    return;
  }

  await emit({ type: "status", stage: "writing", message: "Writing script…" });
  preloadCheckers(); // math.js loads while the first LLM calls are in flight, not on scene 1's critical path
  const lesson =
    (await plannedLesson(id, req, deps, emit)) ?? (await streamLesson(id, req, deps, emit)) ?? (await blockingLesson(id, req, deps, emit));

  await deps.store.saveLesson(lesson).catch((e) => console.error("saveLesson failed", e));
  await emit({ type: "status", stage: "ready", message: "Ready" });
  await emit({ type: "done", lessonId: id, cached: false, sceneCount: lesson.scenes.length });
}

type Meta = Omit<Lesson, "scenes">;

/**
 * Main path. Returns null (having shown nothing) if the plan failed before any
 * scene was emitted, so the caller can fall back to the single-call paths.
 */
async function plannedLesson(id: string, req: LessonRequest, deps: LessonDeps, emit: Emit): Promise<Lesson | null> {
  const run = createLimiter(deps.concurrency ?? concurrencyFromEnv());
  const planReq = { doubt: req.doubt, meaning: req.meaning, level: req.level, language: req.language };
  const sceneTokens = deps.maxTokens.scene ?? DEFAULT_MAX_TOKENS_SCENE;
  const title = titleStub(req.meaning);
  const checkLimit = checkTimeLimitMs();

  const freshPlan = () =>
    makePlan(planReq, deps.llm, deps.maxTokens.plan ?? DEFAULT_MAX_TOKENS_PLAN).catch((e) => {
      console.error("[lesson] plan failed:", (e as Error).message);
      return null;
    });
  // Reuse the speculative plan from clarify when there is one; plan afresh if it failed or was aborted.
  const planP: Promise<LessonPlan | null> = deps.plan ? deps.plan.then((p) => p ?? freshPlan()) : freshPlan();

  const baseMeta = (): Meta => ({
    title: req.meaning.slice(0, 120),
    level: req.level,
    subject: "math",
    assumedMeaning: req.meaning.slice(0, 200),
    id,
    doubt: req.doubt,
    language: req.language,
    createdAt: new Date().toISOString(),
    practiceQuestion: { question: "", answer: "" },
    ...(deps.demo ? { demo: true } : {}),
  });
  const metaFromPlan = (p: LessonPlan): Meta => ({
    ...baseMeta(),
    title: p.title,
    level: p.level,
    subject: p.subject,
    assumedMeaning: p.assumedMeaning,
    ...(p.units ? { units: p.units } : {}),
    ...(p.visualLimitations ? { visualLimitations: p.visualLimitations } : {}),
  });
  const ctxFor = (m: Meta): VerifyContext => ({
    llm: deps.llm,
    level: m.level,
    meaning: req.meaning,
    lessonTitle: m.title,
    subject: m.subject,
    units: m.units,
    maxTokens: deps.maxTokens,
    timing: deps.timing,
  });

  /** Scene-level cache: reuse a verified scene for the same stub, else write it. */
  const sceneCacheCtx = (m: Meta) => ({ level: m.level, language: req.language, subject: m.subject, units: m.units, demo: deps.demo });
  const fromSceneCache = async (stub: SceneStub, m: Meta, index: number): Promise<VerifiedScene | null> => {
    if (!deps.store.getScene) return null;
    const hit = await deps.store.getScene(sceneCacheKey(stub, sceneCacheCtx(m))).catch(() => null);
    return hit ? await reuseCachedScene(ctxFor(m), hit, stub.id, { index, checkTimeLimitMs: checkLimit }) : null;
  };
  const toSceneCache = (stub: SceneStub, m: Meta, v: VerifiedScene) => {
    if (v.verification.badge === "unverified" || !deps.store.saveScene) return;
    deps.store.saveScene(sceneCacheKey(stub, sceneCacheCtx(m)), v).catch((e) => console.error("[lesson] saveScene failed:", (e as Error).message));
  };

  let meta: Meta | null = null;
  let plan: LessonPlan | null = null;
  const verified: VerifiedScene[] = [];
  const emitter = createOrderedEmitter<VerifiedScene>(async (index, scene) => {
    if (!meta) {
      meta = plan ? metaFromPlan(plan) : baseMeta();
      await emit({ type: "meta", lesson: meta, ...(plan ? { sceneCount: 1 + plan.scenes.length } : {}) });
      await emit({ type: "status", stage: "checking", message: "Checking the next steps…" });
    }
    verified.push(scene);
    await emit({ type: "scene", index, scene });
  });

  // Scene 1 (title) starts at once, in parallel with the plan, and is never throttled.
  const sceneOne = (async (): Promise<VerifiedScene | null> => {
    try {
      // The title stub depends only on the meaning, so a repeat doubt reuses its verified title scene.
      const cachedOne = await fromSceneCache(title, baseMeta(), 0);
      if (cachedOne) {
        deps.onSceneReady?.(cachedOne, 0);
        return cachedOne;
      }
      const scene = await draftScene({ req: planReq, llm: deps.llm, maxTokens: sceneTokens, outline: null, stub: title, index: 0 });
      // Physics units for any equation in the title scene come from the plan.
      const p = scene.math.length ? await planP : plan;
      const m = p ? metaFromPlan(p) : baseMeta();
      const v = await verifySceneSolo(ctxFor(m), scene, {
        outline: outlineText(p ? outlineOf(p, title) : null),
        index: 0,
        checkTimeLimitMs: checkLimit,
      });
      deps.onSceneReady?.(v, 0);
      if (!scene.math.length) toSceneCache(title, baseMeta(), v);
      return v;
    } catch (e) {
      console.error("[lesson] scene 1 failed:", (e as Error).message);
      return null;
    }
  })();
  const sceneOneSettled = sceneOne.then((v) => emitter.settle(0, v));

  plan = await planP;
  if (!plan) {
    // Nothing shown yet → let the caller use the single-call fallback.
    await sceneOneSettled;
    if (emitter.emittedCount() === 0) return null;
    return finishWithLegacyRest(id, req, deps, emit, meta!, verified);
  }
  const p = plan;
  const fullMeta = metaFromPlan(p);
  if (meta) {
    meta = { ...fullMeta, createdAt: (meta as Meta).createdAt };
    await emit({ type: "meta", lesson: meta, sceneCount: 1 + p.scenes.length });
  }
  const ctx = ctxFor(fullMeta);
  const outline = outlineOf(p, title);
  const outlineTxt = outlineText(outline);
  const stubs = [title, ...p.scenes];

  const jobs = p.scenes.map(async (stub, k) => {
    const slot = k + 1;
    let result: VerifiedScene | null = null;
    try {
      const cachedScene = await fromSceneCache(stub, fullMeta, slot);
      if (cachedScene) {
        deps.onSceneReady?.(cachedScene, slot);
        await sceneOneSettled;
        await emitter.settle(slot, cachedScene);
        return;
      }
      const scene = await run(
        () =>
          draftScene({
            req: planReq,
            llm: deps.llm,
            maxTokens: sceneTokens,
            outline,
            stub,
            prevGoal: stubs[slot - 1]?.goal,
            nextGoal: stubs[slot + 1]?.goal,
            index: slot,
          }),
        slot,
      );
      result = await verifySceneSolo(ctx, scene, { outline: outlineTxt, index: slot, run, checkTimeLimitMs: checkLimit });
      deps.onSceneReady?.(result, slot);
      toSceneCache(stub, fullMeta, result);
    } catch (e) {
      console.error(`[lesson] scene ${slot + 1} failed:`, (e as Error).message);
    }
    await sceneOneSettled; // keep settle() calls ordered after slot 0 is known
    await emitter.settle(slot, result);
  });
  await Promise.all([sceneOneSettled, ...jobs]);
  await emitter.flush();
  if (!verified.length) throw new Error("No scene could be written");

  const finalMeta: Meta = { ...(meta ?? fullMeta), practiceQuestion: p.practiceQuestion };
  await emit({ type: "meta", lesson: finalMeta, sceneCount: verified.length });
  return { ...finalMeta, scenes: verified };
}

/**
 * The plan failed after scene 1 was already playing: write the rest in one
 * blocking call (old path), drop its own title scene, verify and append.
 */
async function finishWithLegacyRest(id: string, req: LessonRequest, deps: LessonDeps, emit: Emit, meta: Meta, verified: VerifiedScene[]) {
  const draft = await generateValidated(
    deps.llm,
    {
      task: "lesson",
      role: "draft",
      instructions: LESSON_SYSTEM,
      prompt: lessonPrompt(req),
      maxTokens: deps.maxTokens.lesson,
      temperature: 0.4,
      demoInput: { doubt: req.doubt, meaning: req.meaning, level: req.level },
    },
    LessonDraftSchema,
  );
  const { scenes: all, ...header } = draft;
  const rest = all.filter((s, i) => !(i === 0 && s.template === "title")).map((s, i) => ({ ...s, id: `r${i + 2}` }) as Scene);
  const fullMeta: Meta = { ...meta, ...header, id, doubt: req.doubt, language: req.language };
  const offset = verified.length;
  await emit({ type: "meta", lesson: fullMeta, sceneCount: offset + rest.length });
  const more = await verifyScenes(
    { llm: deps.llm, level: header.level, meaning: req.meaning, lessonTitle: header.title, subject: header.subject, units: header.units, maxTokens: deps.maxTokens, timing: deps.timing },
    rest,
    (i, scene) => emit({ type: "scene", index: offset + i, scene }),
  );
  verified.push(...more);
  await emit({ type: "meta", lesson: fullMeta, sceneCount: verified.length });
  return { ...fullMeta, scenes: verified };
}

/** Fallback 1. Returns null (having shown nothing) if the stream was unusable, so the caller can fall back. */
async function streamLesson(id: string, req: LessonRequest, deps: LessonDeps, emit: Emit): Promise<Lesson | null> {
  const parser = createLessonStreamParser();
  let meta: Omit<Lesson, "scenes"> | null = null;
  let ctx: VerifyContext | null = null;
  let arrived = 0;
  let group: Promise<Scene | null>[] = [];
  const usedIds = new Set<string>();
  const verified: VerifiedScene[] = [];
  let emitted = 0;
  let chain: Promise<void> = Promise.resolve();

  /** Review a closed group, then verify/repair each scene and emit them in order. */
  const launchGroup = () => {
    if (!group.length || !ctx) return;
    const c = ctx;
    const pending = Promise.all(group);
    group = [];
    const results = pending.then(async (maybe) => {
      const scenes = maybe.filter((s): s is Scene => !!s);
      if (!scenes.length) return [];
      const review = await runReviewer(c, scenes);
      return Promise.all(scenes.map((s) => verifyScene(c, s, review)));
    });
    chain = chain.then(async () => {
      for (const v of await results) {
        verified.push(v);
        await emit({ type: "scene", index: emitted++, scene: v });
      }
    });
  };

  const uniqueId = (s: Scene): Scene => {
    let sid = s.id;
    while (usedIds.has(sid)) sid = `${s.id}-${usedIds.size}`;
    usedIds.add(sid);
    return { ...s, id: sid } as Scene;
  };

  const accept = (raw: unknown, c: VerifyContext): Promise<Scene | null> => {
    const r = SceneSchema.safeParse(raw);
    if (r.success) return Promise.resolve(uniqueId(r.data));
    // Malformed scene: ask the writer to fix just this one.
    return repairScene(c, raw as Scene, [`Scene JSON is invalid:\n${formatZodError(r.error)}`]).then((s) => (s ? uniqueId(s) : null));
  };

  try {
    for await (const chunk of deps.llm.stream({
      task: "lesson",
      role: "draft",
      instructions: LESSON_SYSTEM,
      prompt: lessonPrompt(req),
      maxTokens: deps.maxTokens.lesson,
      temperature: 0.4,
      demoInput: { doubt: req.doubt, meaning: req.meaning, level: req.level },
    })) {
      const u = parser.push(chunk);
      if (u.meta && !meta) {
        const h = LessonHeaderSchema.safeParse(u.meta);
        const header = h.success
          ? h.data
          : { title: req.meaning.slice(0, 120), level: req.level, subject: "math" as const, assumedMeaning: req.meaning.slice(0, 200) };
        meta = {
          ...header,
          id,
          doubt: req.doubt,
          language: req.language,
          createdAt: new Date().toISOString(),
          practiceQuestion: { question: "", answer: "" },
          ...(deps.demo ? { demo: true } : {}),
        };
        ctx = {
          llm: deps.llm,
          level: header.level,
          meaning: req.meaning,
          lessonTitle: header.title,
          subject: header.subject,
          units: header.units,
          maxTokens: deps.maxTokens,
          timing: deps.timing,
        };
        await emit({ type: "meta", lesson: meta });
        await emit({ type: "status", stage: "checking", message: "Checking math…" });
      }
      for (const raw of u.scenes) {
        if (!ctx || arrived >= MAX_SCENES) continue;
        group.push(accept(raw, ctx));
        arrived++;
        if (GROUP_BOUNDARIES.has(arrived)) launchGroup();
      }
    }
  } catch (e) {
    if (!meta) throw e; // nothing shown yet: the route reports the error
    console.error("[lesson] stream ended early:", (e as Error).message);
  }

  if (!meta || arrived === 0) return null;
  launchGroup();
  await chain;
  if (!verified.length) throw new Error("No scene could be checked");

  // The practice question comes after the scenes in the JSON.
  let practice = FALLBACK_PRACTICE;
  try {
    const full = extractJson(parser.text()) as { practiceQuestion?: unknown };
    const p = PracticeSchema.safeParse(full.practiceQuestion);
    if (p.success) practice = p.data;
  } catch {
    /* keep fallback */
  }
  const finalMeta = { ...meta, practiceQuestion: practice };
  await emit({ type: "meta", lesson: finalMeta, sceneCount: verified.length });
  return { ...finalMeta, scenes: verified };
}

/** Fallback 2: slow path (non-streaming, with one validation retry), used if streaming produced nothing usable. */
async function blockingLesson(id: string, req: LessonRequest, deps: LessonDeps, emit: Emit): Promise<Lesson> {
  const draft = await generateValidated(
    deps.llm,
    {
      task: "lesson",
      role: "draft",
      instructions: LESSON_SYSTEM,
      prompt: lessonPrompt(req),
      maxTokens: deps.maxTokens.lesson,
      temperature: 0.4,
      demoInput: { doubt: req.doubt, meaning: req.meaning, level: req.level },
    },
    LessonDraftSchema,
  );
  const { scenes: draftScenes, ...rest } = draft;
  const meta: Omit<Lesson, "scenes"> = {
    ...rest,
    id,
    doubt: req.doubt,
    language: req.language,
    createdAt: new Date().toISOString(),
    ...(deps.demo ? { demo: true } : {}),
  };
  await emit({ type: "meta", lesson: meta, sceneCount: draftScenes.length });
  await emit({ type: "status", stage: "checking", message: "Checking math…" });
  const scenes = await verifyScenes(
    {
      llm: deps.llm,
      level: draft.level,
      meaning: req.meaning,
      lessonTitle: draft.title,
      subject: draft.subject,
      units: draft.units,
      maxTokens: deps.maxTokens,
      timing: deps.timing,
    },
    draftScenes,
    (index, scene) => emit({ type: "scene", index, scene }),
    { practiceQuestion: draft.practiceQuestion },
  );
  return { ...meta, scenes };
}
