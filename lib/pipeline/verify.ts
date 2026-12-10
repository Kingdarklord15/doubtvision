/**
 * Verification pipeline: local checks + reviewer agent + repair loop.
 *
 *   for every scene:  local checks (symbolic, numeric, units, graph)
 *   whole lesson:     reviewer agent (separate, stronger model)
 *   failing scenes:   send errors to the writer to fix THAT scene (max 2 tries),
 *                     re-check; if still failing → keep it, labelled "⚠ unverified".
 *
 * Scenes are emitted in order as soon as each one is final, so the player can
 * start on scene 1 while later scenes are still being repaired.
 */
import { checkSceneLocal, type CheckContext } from "@/lib/checkers";
import { generateValidated, type LlmClient } from "@/lib/llm";
import { REPAIR_SYSTEM, repairPrompt } from "@/lib/prompts/repair";
import { REVIEWER_SYSTEM, reviewerPrompt } from "@/lib/prompts/reviewer";
import type { Timing } from "./timing";
import {
  ReviewSchema,
  SceneSchema,
  type Level,
  type Review,
  type Scene,
  type SceneBadge,
  type SceneVerification,
  type StepResult,
  type VerifiedScene,
} from "@/lib/schema/lesson";

export const MAX_REPAIRS = 2;

export interface VerifyContext extends CheckContext {
  llm: LlmClient;
  level: Level;
  meaning: string;
  lessonTitle: string;
  maxTokens: { repair: number; review: number };
  timing?: Timing;
}

function timedChecks(ctx: VerifyContext, scene: Scene) {
  const end = ctx.timing?.start("scene.checks");
  const r = checkSceneLocal(scene, ctx);
  end?.();
  return r;
}

type ReviewOutcome = { ok: true; review: Review } | { ok: false; error: string };

export async function runReviewer(ctx: VerifyContext, scenes: Scene[], extra?: { practiceQuestion?: unknown }): Promise<ReviewOutcome> {
  try {
    const review = await generateValidated(
      ctx.llm,
      {
        task: "review",
        role: "review",
        instructions: REVIEWER_SYSTEM,
        prompt: reviewerPrompt({
          level: ctx.level,
          meaning: ctx.meaning,
          lessonJson: JSON.stringify({ title: ctx.lessonTitle, scenes, ...extra }),
        }),
        maxTokens: ctx.maxTokens.review,
        temperature: 0,
        trace: { stage: "review" },
      },
      ReviewSchema,
    );
    return { ok: true, review };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

function issuesFor(review: ReviewOutcome, sceneId: string): string[] {
  if (!review.ok) return [];
  return review.review.issues.filter((i) => i.sceneId === sceneId).map((i) => `Reviewer (${i.kind}): ${i.problem}`);
}

function badgeFor(scene: Scene, steps: StepResult[], issues: string[], reviewed: boolean): SceneBadge {
  if (issues.length || steps.some((s) => s.status === "unverified")) return "unverified";
  if (!reviewed) return "unverified";
  if (steps.length > 0 && steps.every((s) => s.status === "verified")) return "verified";
  return "reviewed";
}

export async function repairScene(ctx: VerifyContext, scene: Scene, errors: string[]): Promise<Scene | null> {
  try {
    const fixed = await generateValidated(
      ctx.llm,
      {
        task: "repair",
        role: "draft",
        instructions: REPAIR_SYSTEM,
        prompt: repairPrompt({ lessonTitle: ctx.lessonTitle, level: ctx.level, units: ctx.units, scene, errors }),
        maxTokens: ctx.maxTokens.repair,
        temperature: 0.2,
        demoInput: { scene },
        trace: { stage: "scene.repair" },
      },
      SceneSchema,
    );
    return { ...fixed, id: scene.id } as Scene;
  } catch {
    return null;
  }
}

/** Checks + repairs one scene. `review` is the lesson-level review (or null to review this scene alone). */
export async function verifyScene(ctx: VerifyContext, scene: Scene, review: ReviewOutcome | null): Promise<VerifiedScene> {
  let current = scene;
  let local = timedChecks(ctx, current);
  let rev = review ?? (await runReviewer(ctx, [current]));
  let reviewIssues = issuesFor(rev, current.id);
  let attempts = 0;

  while ((local.errors.length || reviewIssues.length) && attempts < MAX_REPAIRS) {
    attempts++;
    const fixed = await repairScene(ctx, current, [...local.errors, ...reviewIssues]);
    if (!fixed) continue;
    const hadReviewIssues = reviewIssues.length > 0;
    current = fixed;
    local = timedChecks(ctx, current);
    if (hadReviewIssues) {
      // Re-review only this scene with the strict reviewer.
      rev = await runReviewer(ctx, [current]);
      reviewIssues = issuesFor(rev, current.id);
    }
  }

  const reviewerFailed = !rev.ok;
  const issues = [...local.errors, ...reviewIssues];
  if (reviewerFailed) issues.push("The reviewer could not check this scene, so it is shown as unverified.");
  const verification: SceneVerification = {
    badge: badgeFor(current, local.steps, issues, !reviewerFailed),
    steps: local.steps,
    issues,
    repairAttempts: attempts,
  };
  return { ...current, verification } as VerifiedScene;
}

/**
 * Verifies all scenes. Calls onScene(index, scene) in scene order as each
 * becomes final. Returns all verified scenes.
 */
export async function verifyScenes(
  ctx: VerifyContext,
  scenes: Scene[],
  onScene: (index: number, scene: VerifiedScene) => void | Promise<void>,
  extra?: { practiceQuestion?: unknown },
): Promise<VerifiedScene[]> {
  const review = await runReviewer(ctx, scenes, extra);
  const jobs = scenes.map((s) => verifyScene(ctx, s, review));
  const out: VerifiedScene[] = [];
  for (let i = 0; i < jobs.length; i++) {
    const v = await jobs[i];
    out.push(v);
    await onScene(i, v);
  }
  return out;
}
