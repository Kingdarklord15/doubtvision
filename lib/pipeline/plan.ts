/**
 * Plan + per-scene drafting.
 *
 *   makePlan()    small outline call (title, units, 4–7 scene stubs, practice question)
 *   draftScene()  writes ONE scene from its stub (outline + neighbour goals as context)
 *
 * Both validate with Zod and retry once with the errors (generateValidated).
 */
import { generateValidated, type LlmClient } from "@/lib/llm";
import { PLAN_SYSTEM, planPrompt } from "@/lib/prompts/plan";
import { SCENE_SYSTEM, scenePrompt, type SceneOutline } from "@/lib/prompts/scene";
import { LessonPlanSchema, sceneForStub, type LessonPlan, type Level, type Scene, type SceneStub } from "@/lib/schema/lesson";

export interface PlanRequest {
  doubt: string;
  meaning: string;
  level: Level;
  language: string;
}

export const DEFAULT_MAX_TOKENS_PLAN = 900;
export const DEFAULT_MAX_TOKENS_SCENE = 1400;

/** Scene 1 is always the title scene. It is written in parallel with the plan, so it has a fixed stub. */
export function titleStub(meaning: string): SceneStub {
  return {
    id: "s1",
    template: "title",
    goal: `Say what we are explaining (${meaning.slice(0, 140)}) and why it matters, in one breath`.slice(0, 200),
    duration_s: 7,
  };
}

export function makePlan(req: PlanRequest, llm: LlmClient, maxTokens: number, signal?: AbortSignal): Promise<LessonPlan> {
  return generateValidated(
    llm,
    {
      task: "plan",
      role: "draft",
      instructions: PLAN_SYSTEM,
      prompt: planPrompt(req),
      maxTokens,
      temperature: 0.3,
      signal,
      demoInput: { doubt: req.doubt, meaning: req.meaning, level: req.level },
      trace: { stage: "plan" },
    },
    LessonPlanSchema,
  );
}

export function outlineOf(plan: LessonPlan, title: SceneStub): SceneOutline {
  return { title: plan.title, subject: plan.subject, units: plan.units, stubs: [title, ...plan.scenes] };
}

export async function draftScene(args: {
  req: PlanRequest;
  llm: LlmClient;
  maxTokens: number;
  outline: SceneOutline | null;
  stub: SceneStub;
  prevGoal?: string;
  nextGoal?: string;
  index: number;
}): Promise<Scene> {
  const { req, stub } = args;
  const scene = await generateValidated(
    args.llm,
    {
      task: "scene",
      role: "draft",
      instructions: SCENE_SYSTEM,
      prompt: scenePrompt({ ...req, outline: args.outline, stub, prevGoal: args.prevGoal, nextGoal: args.nextGoal }),
      maxTokens: args.maxTokens,
      temperature: 0.4,
      demoInput: { doubt: req.doubt, meaning: req.meaning, level: req.level, stub },
      trace: { stage: "scene.draft", scene: args.index },
    },
    sceneForStub(stub),
  );
  return { ...scene, id: stub.id } as Scene;
}
