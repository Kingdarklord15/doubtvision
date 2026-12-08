/**
 * Lesson generation: cache → write (strict JSON) → verify/repair → stream scenes.
 */
import { lessonKey } from "@/lib/cache-key";
import { generateValidated, type LlmClient } from "@/lib/llm";
import { LESSON_SYSTEM, lessonPrompt } from "@/lib/prompts/lesson";
import type { LessonEvent } from "@/lib/schema/events";
import { LessonDraftSchema, type Lesson, type LessonDraft, type Level } from "@/lib/schema/lesson";
import type { Store } from "@/lib/storage";
import { verifyScenes } from "./verify";

export interface LessonRequest {
  doubt: string;
  meaning: string;
  /** Stable topic for caching (clarify's canonicalTopic, or the chosen meaning). */
  topicKey: string;
  level: Level;
  language: string;
}

export interface LessonDeps {
  llm: LlmClient;
  store: Store;
  demo: boolean;
  maxTokens: { lesson: number; repair: number; review: number };
}

/** Scales duration hints so the total lands in 60–120 s (playback follows narration anyway). */
export function normaliseDurations(draft: LessonDraft): LessonDraft {
  const total = draft.scenes.reduce((s, sc) => s + sc.durationHintSec, 0);
  const target = Math.min(120, Math.max(60, total));
  if (total === target) return draft;
  const k = target / total;
  return { ...draft, scenes: draft.scenes.map((s) => ({ ...s, durationHintSec: Math.round(s.durationHintSec * k * 10) / 10 })) };
}

export async function generateLesson(req: LessonRequest, deps: LessonDeps, emit: (e: LessonEvent) => void | Promise<void>) {
  const id = lessonKey(req.topicKey || req.meaning, req.level, req.language);

  const cached = await deps.store.getLesson(id).catch(() => null);
  // Serve from cache only when fully checked, so a lesson with an "unverified"
  // scene gets a fresh attempt next time instead of being repeated forever.
  // A demo-mode lesson is never served once a real AI key is configured (and vice versa).
  if (cached && !!cached.demo === deps.demo && cached.scenes.every((s) => s.verification.badge !== "unverified")) {
    await emit({ type: "status", stage: "cache", message: "Found a ready lesson" });
    const { scenes, ...meta } = cached;
    await emit({ type: "meta", lesson: meta, sceneCount: scenes.length });
    for (let i = 0; i < scenes.length; i++) await emit({ type: "scene", index: i, scene: scenes[i] });
    await emit({ type: "done", lessonId: id, cached: true });
    return;
  }

  await emit({ type: "status", stage: "writing", message: "Writing script…" });
  const draft = normaliseDurations(
    await generateValidated(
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
    ),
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

  const lesson: Lesson = { ...meta, scenes };
  await deps.store.saveLesson(lesson).catch((e) => console.error("saveLesson failed", e));
  await emit({ type: "status", stage: "ready", message: "Ready" });
  await emit({ type: "done", lessonId: id, cached: false });
}
