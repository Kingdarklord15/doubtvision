/**
 * Lesson generation: cache → stream the script → check + review scenes in
 * small groups while the rest is still being written → emit each scene, in
 * order, as soon as it has passed its checks.
 *
 * Review groups: [scene 1] alone (so playback can start within seconds),
 * [scenes 2–3], then [everything else]. That is ~4 LLM calls per lesson,
 * which keeps us inside free-tier rate limits.
 *
 * The opening title has no maths in it, so it is also sent straight away as a
 * "preview" (marked "checking…") while its review is still running.
 */
import { lessonKey } from "@/lib/cache-key";
import { OUT_OF_SCOPE, StudentError } from "@/lib/errors";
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
  type Level,
  type Scene,
  type VerifiedScene,
} from "@/lib/schema/lesson";
import type { Store } from "@/lib/storage";
import { createLessonStreamParser } from "./stream-parser";
import { repairScene, runReviewer, verifyScene, verifyScenes, type VerifyContext } from "./verify";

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
  /** The saved lesson, if the caller has already looked it up (null = not found). */
  saved?: Lesson | null;
  demo: boolean;
  maxTokens: { lesson: number; repair: number; review: number };
}

type Emit = (e: LessonEvent) => void | Promise<void>;

/**
 * Can this saved lesson be played again? Only when fully checked (a lesson with
 * an "unverified" scene gets a fresh attempt), and never across demo/real mode.
 */
export function isReusable(lesson: Lesson | null, demo: boolean): lesson is Lesson {
  return (
    !!lesson &&
    !!lesson.demo === demo &&
    lesson.scenes.every((s) => s.verification.badge !== "unverified")
  );
}

/** After which scene counts a review group closes (1 → scene 1 alone, 3 → scenes 2–3). */
const GROUP_BOUNDARIES = new Set([1, 3]);
const MAX_SCENES = 8;

const FALLBACK_PRACTICE = {
  question: "Explain this idea in your own words, then try one example yourself.",
  answer: "Compare your explanation with the recap scene. Ask the tutor if any step is unclear.",
};

export async function generateLesson(req: LessonRequest, deps: LessonDeps, emit: Emit) {
  const id = lessonKey(req.topicKey || req.meaning, req.level, req.language);

  const cached =
    deps.saved === undefined ? await deps.store.getLesson(id).catch(() => null) : deps.saved;
  if (isReusable(cached, deps.demo)) {
    await emit({ type: "status", stage: "cache", message: "Found a ready lesson" });
    const { scenes, ...meta } = cached;
    await emit({ type: "meta", lesson: meta, sceneCount: scenes.length });
    for (let i = 0; i < scenes.length; i++)
      await emit({ type: "scene", index: i, scene: scenes[i] });
    await emit({
      type: "done",
      lessonId: id,
      cached: true,
      complete: true,
      sceneCount: scenes.length,
    });
    return;
  }

  await emit({ type: "status", stage: "writing", message: "Writing script…" });
  const { lesson, complete } = (await streamLesson(id, req, deps, emit)) ?? {
    lesson: await blockingLesson(id, req, deps, emit),
    complete: true,
  };

  // If the AI was cut off half way, the student still sees what is ready, but we don't keep it.
  if (complete)
    await deps.store.saveLesson(lesson).catch((e) => console.error("saveLesson failed", e));
  await emit({ type: "status", stage: "ready", message: "Ready" });
  await emit({
    type: "done",
    lessonId: id,
    cached: false,
    complete,
    sceneCount: lesson.scenes.length,
  });
}

/** The scene, if it is a plain title with no equations to check. */
function titleOnly(raw: unknown): VerifiedScene | null {
  const r = SceneSchema.safeParse(raw);
  if (!r.success || r.data.template !== "title" || r.data.math.length) return null;
  return {
    ...r.data,
    verification: { badge: "checking", steps: [], issues: [], repairAttempts: 0 },
  };
}

/** Fast path. Returns null (having shown nothing) if the stream was unusable, so the caller can fall back. */
async function streamLesson(
  id: string,
  req: LessonRequest,
  deps: LessonDeps,
  emit: Emit,
): Promise<{ lesson: Lesson; complete: boolean } | null> {
  const parser = createLessonStreamParser();
  let meta: Omit<Lesson, "scenes"> | null = null;
  let ctx: VerifyContext | null = null;
  let arrived = 0;
  let complete = true;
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
    return repairScene(c, raw as Scene, [
      `Scene JSON is invalid:\n${formatZodError(r.error)}`,
    ]).then((s) => (s ? uniqueId(s) : null));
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
          : {
              title: req.meaning.slice(0, 120),
              level: req.level,
              subject: "math" as const,
              assumedMeaning: req.meaning.slice(0, 200),
            };
        if (header.subject === "other") throw new StudentError(OUT_OF_SCOPE);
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
        };
        await emit({ type: "meta", lesson: meta });
        await emit({ type: "status", stage: "checking", message: "Checking math…" });
      }
      for (const raw of u.scenes) {
        if (!ctx || arrived >= MAX_SCENES) continue;
        if (arrived === 0) {
          const title = titleOnly(raw);
          if (title) await emit({ type: "preview", scene: title });
        }
        group.push(accept(raw, ctx));
        arrived++;
        if (GROUP_BOUNDARIES.has(arrived)) launchGroup();
      }
    }
  } catch (e) {
    if (!meta) throw e; // nothing shown yet: the route reports the error
    complete = false;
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
  return { lesson: { ...finalMeta, scenes: verified }, complete };
}

/** Slow path (non-streaming, with one validation retry), used if streaming produced nothing usable. */
async function blockingLesson(
  id: string,
  req: LessonRequest,
  deps: LessonDeps,
  emit: Emit,
): Promise<Lesson> {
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
    },
    draftScenes,
    (index, scene) => emit({ type: "scene", index, scene }),
    { practiceQuestion: draft.practiceQuestion },
  );
  return { ...meta, scenes };
}
