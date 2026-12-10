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
import type { CheckContext } from "@/lib/checkers";
import { generateValidated, type LlmClient } from "@/lib/llm";
import { REPAIR_SYSTEM, repairPrompt } from "@/lib/prompts/repair";
import { REVIEWER_SYSTEM, reviewerPrompt, sceneReviewerPrompt } from "@/lib/prompts/reviewer";
import { isTimeoutError } from "@/lib/checkers/deadline";
import type { LocalSceneCheck } from "@/lib/checkers";

/**
 * The checkers (and math.js, ~0.5 s to load cold) are imported on first use, so
 * routes and requests that never check math (cached lessons, clarify) don't pay
 * for them at cold start.
 */
let checkersModule: Promise<typeof import("@/lib/checkers")> | null = null;
const checkers = () => (checkersModule ??= import("@/lib/checkers"));

/** Starts loading the checkers in the background (called when an uncached lesson begins, behind the LLM calls). */
export function preloadCheckers(): void {
  void checkers().catch(() => {
    checkersModule = null;
  });
}
import type { RunLimited } from "./limiter";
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

async function timedChecks(ctx: VerifyContext, scene: Scene) {
  const { checkSceneLocal } = await checkers();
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

export function badgeFor(scene: Scene, steps: StepResult[], issues: string[], reviewed: boolean): SceneBadge {
  if (issues.length || steps.some((s) => s.status === "unverified")) return "unverified";
  if (!reviewed) return "unverified";
  if (steps.length > 0 && steps.every((s) => s.status === "verified")) return "verified";
  return "reviewed";
}

export async function repairScene(ctx: VerifyContext, scene: Scene, errors: string[], index?: number): Promise<Scene | null> {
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
        trace: { stage: "scene.repair", scene: index },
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
  let local = await timedChecks(ctx, current);
  let rev = review ?? (await runReviewer(ctx, [current]));
  let reviewIssues = issuesFor(rev, current.id);
  let attempts = 0;

  while ((local.errors.length || reviewIssues.length) && attempts < MAX_REPAIRS) {
    attempts++;
    const fixed = await repairScene(ctx, current, [...local.errors, ...reviewIssues]);
    if (!fixed) continue;
    const hadReviewIssues = reviewIssues.length > 0;
    current = fixed;
    local = await timedChecks(ctx, current);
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

/* ---------- Per-scene pipeline ---------- */

/** Reviews ONE scene with the lesson outline as context. */
export async function runSceneReview(ctx: VerifyContext, scene: Scene, outline: string, index?: number): Promise<ReviewOutcome> {
  try {
    const review = await generateValidated(
      ctx.llm,
      {
        task: "review",
        role: "review",
        instructions: REVIEWER_SYSTEM,
        prompt: sceneReviewerPrompt({ level: ctx.level, meaning: ctx.meaning, outline, sceneJson: JSON.stringify(scene) }),
        maxTokens: ctx.maxTokens.review,
        temperature: 0,
        trace: { stage: "scene.review", scene: index },
      },
      ReviewSchema,
    );
    return { ok: true, review };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export interface SoloOptions {
  /** Outline text (see outlineText in lib/prompts/scene.ts). */
  outline: string;
  /** 0-based scene index: timing label and limiter priority. */
  index: number;
  /** Concurrency limiter for this scene's LLM calls (review, repair). */
  run?: RunLimited;
  /** Time cap for this scene's deterministic checks. */
  checkTimeLimitMs?: number;
}

/**
 * One scene, on its own:
 *   deterministic checks → (fail) repair → re-check …             no reviewer call on a broken scene
 *                        → (pass) reviewer (this scene + outline) → (issues) repair → re-check → re-review
 * At most MAX_REPAIRS repairs in total. Badges follow badgeFor(): "verified"/"reviewed" only
 * when the checks passed AND the reviewer reviewed this exact version of the scene.
 * Checks that hit the time cap are not sent to repair (a rewrite can't fix a slow checker);
 * the scene is shown "⚠ unverified: check timed out".
 */
export async function verifySceneSolo(ctx: VerifyContext, scene: Scene, o: SoloOptions): Promise<VerifiedScene> {
  const run = <T>(fn: () => Promise<T>) => (o.run ? o.run(fn, o.index) : fn());
  const { checkSceneLocal } = await checkers();
  const check = (s: Scene): LocalSceneCheck => {
    const end = ctx.timing?.start("scene.checks", { scene: o.index });
    const r = checkSceneLocal(s, ctx, { timeLimitMs: o.checkTimeLimitMs });
    end?.();
    return r;
  };
  const fixable = (l: LocalSceneCheck) => l.errors.filter((e) => !isTimeoutError(e));

  let current = scene;
  let local = check(current);
  let attempts = 0;
  let rev: ReviewOutcome | null = null;
  let revFor: Scene | null = null;
  let reviewIssues: string[] = [];

  for (;;) {
    if (local.errors.length) {
      const errs = fixable(local);
      if (!errs.length || attempts >= MAX_REPAIRS) break;
      attempts++;
      const fixed = await run(() => repairScene(ctx, current, errs, o.index));
      if (fixed) {
        current = fixed;
        local = check(current);
      }
      continue;
    }
    if (revFor !== current) {
      rev = await run(() => runSceneReview(ctx, current, o.outline, o.index));
      revFor = current;
      // One scene was reviewed, so every issue belongs to it (whatever sceneId the reviewer wrote).
      reviewIssues = rev.ok ? rev.review.issues.map((i) => `Reviewer (${i.kind}): ${i.problem}`) : [];
    }
    if (!reviewIssues.length || attempts >= MAX_REPAIRS) break;
    attempts++;
    const fixed = await run(() => repairScene(ctx, current, reviewIssues, o.index));
    if (fixed) {
      current = fixed;
      local = check(current);
      reviewIssues = [];
    }
  }

  const reviewedThis = revFor === current && rev !== null;
  const issues = [...local.errors, ...(reviewedThis ? reviewIssues : [])];
  if (reviewedThis && !rev!.ok) issues.push("The reviewer could not check this scene, so it is shown as unverified.");
  if (!reviewedThis) {
    issues.push(
      local.timedOut && !fixable(local).length
        ? "Not sent to the reviewer: a check timed out."
        : "Not sent to the reviewer because the automatic checks still fail.",
    );
  }
  const reviewed = reviewedThis && rev!.ok;
  const verification: SceneVerification = {
    badge: badgeFor(current, local.steps, issues, reviewed),
    steps: local.steps,
    issues,
    repairAttempts: attempts,
  };
  return { ...current, verification } as VerifiedScene;
}

/**
 * Reuses a cached, fully verified scene for a new lesson. Its deterministic
 * checks are re-run now (cheap, and guards against checker changes); if they no
 * longer pass, returns null and the scene is written afresh. The reviewer's
 * verdict carries over: the stub, level, language, subject and units all match.
 */
export async function reuseCachedScene(
  ctx: VerifyContext,
  cached: VerifiedScene,
  id: string,
  o: { index: number; checkTimeLimitMs?: number },
): Promise<VerifiedScene | null> {
  if (cached.verification.badge === "unverified") return null;
  const scene = { ...cached, id } as Scene & { verification?: unknown };
  delete scene.verification;
  if (!SceneSchema.safeParse(scene).success) return null;
  const { checkSceneLocal } = await checkers();
  const end = ctx.timing?.start("scene.cache", { scene: o.index });
  const local = checkSceneLocal(scene, ctx, { timeLimitMs: o.checkTimeLimitMs });
  end?.();
  if (local.errors.length) return null;
  const verification: SceneVerification = {
    badge: badgeFor(scene, local.steps, [], true),
    steps: local.steps,
    issues: [],
    repairAttempts: 0,
  };
  return { ...scene, verification } as VerifiedScene;
}
