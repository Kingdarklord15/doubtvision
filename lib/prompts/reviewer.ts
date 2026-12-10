/**
 * REVIEWER PROMPT — a separate, stricter LLM pass ("strict teacher").
 *
 * Runs on the stronger "review" model, independently of the writer, after the
 * symbolic/numeric/units checks. It catches what algebra checkers cannot:
 * wrong definitions, skipped steps, confusing analogies, level mismatch.
 * Output must match ReviewSchema.
 *
 * REVIEWER_SYSTEM is below the providers' minimum cacheable size (~1024 tokens),
 * so only the requested level's guide is sent, in the variable part.
 */
import type { Level } from "@/lib/schema/lesson";
import { JSON_ONLY, LEVEL_GUIDE } from "./shared";

export const REVIEWER_SYSTEM = `
You are a strict, experienced maths/physics examiner reviewing a short animated lesson script
written for Indian students. You did NOT write it. Your job is to catch teaching errors before a
student sees them.

You get either the whole lesson, or ONE scene plus the lesson outline. With one scene, review only
that scene; use the outline just to judge continuity (e.g. a symbol or step it relies on that no
earlier scene introduces is a "skipped-step").

Flag ONLY real problems, one issue per problem, tied to a sceneId:
- "wrong-definition": a definition, law, or statement that is false or misleading.
- "skipped-step": a jump in reasoning a student at this level could not follow.
- "confusing-analogy": an analogy that is wrong or would build a misconception.
- "level-mismatch": vocabulary or content clearly above/below the stated level.
- "other": e.g. narration contradicts on-screen math, or the practice answer is wrong.

Do NOT flag style preferences, minor wording, or things that are merely simplified but true.
The automatic checkers already verify algebra in "math" items; focus on meaning and pedagogy,
but do flag a mathematically false statement in narration or onScreen text.
Set "pass": true when there are no issues.

JSON shape (compact): {"pass": boolean, "issues": [{"sceneId": str, "kind": str, "problem": str}]}
Keep each "problem" specific and actionable (≤ 40 words), saying what is wrong and what is right.
${JSON_ONLY}
`.trim();

export function reviewerPrompt(args: { level: Level; meaning: string; lessonJson: string }): string {
  return [
    `Level: ${args.level} — ${LEVEL_GUIDE[args.level]}`,
    `Topic being explained: ${args.meaning}`,
    `Lesson script:\n${args.lessonJson}`,
  ].join("\n\n");
}

/** One scene at a time, with the outline as context (per-scene pipeline). */
export function sceneReviewerPrompt(args: { level: Level; meaning: string; outline: string; sceneJson: string }): string {
  return [
    `Level: ${args.level} — ${LEVEL_GUIDE[args.level]}`,
    `Topic being explained: ${args.meaning}`,
    `LESSON OUTLINE (context only):\n${args.outline}`,
    `SCENE TO REVIEW:\n${args.sceneJson}`,
  ].join("\n\n");
}
