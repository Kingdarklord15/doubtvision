/**
 * Lesson schema — the single contract between the LLM writer, the checkers,
 * the player and the chat tutor. Every LLM lesson/scene is validated here.
 */
import { z } from "zod";

export const LevelSchema = z.enum(["class10", "class12", "college"]);
export type Level = z.infer<typeof LevelSchema>;

export const SubjectSchema = z.enum(["math", "physics", "other"]);
export type Subject = z.infer<typeof SubjectSchema>;

export const TemplateSchema = z.enum([
  "title",
  "concept",
  "equationSteps",
  "graph",
  "comparison",
  "example",
  "commonMistake",
  "recap",
  "diagram",
]);
export type TemplateName = z.infer<typeof TemplateSchema>;

/**
 * A machine-checkable math step.
 * - equality / simplify: "lhs = rhs" must be an identity.
 * - derivative: "d/dx (f) = g" — we differentiate f and compare to g.
 * - solve: "equation ; var = value-or-expr" — we substitute and check the equation holds.
 * - relation: a physics law/definition (e.g. "v = u + a*t"). Cannot be proven
 *   symbolically, so it is only units-checked and is never labelled "verified".
 */
export const MathTypeSchema = z.enum(["equality", "derivative", "simplify", "solve", "relation"]);
export type MathType = z.infer<typeof MathTypeSchema>;

export const MathItemSchema = z.object({
  display: z.string().min(1).max(400),
  check: z.string().min(1).max(400),
  type: MathTypeSchema,
});
export type MathItem = z.infer<typeof MathItemSchema>;

const short = z.string().max(120);

const X = z.number().min(0).max(100);
const Y = z.number().min(0).max(60);
const Pt = z.tuple([X, Y]);
const Color = z.enum(["accent", "teal", "white", "muted", "rose"]).optional();
const Label = z.string().max(40).optional();
function DiagramElementSchema() {
  return z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("circle"), x: X, y: Y, r: z.number().min(0.5).max(30), label: Label, color: Color, filled: z.boolean().optional() }),
    z.object({ kind: z.literal("rect"), x: X, y: Y, w: z.number().min(1).max(100), h: z.number().min(1).max(60), label: Label, color: Color }),
    z.object({ kind: z.literal("arrow"), from: Pt, to: Pt, label: Label, color: Color }),
    z.object({ kind: z.literal("line"), from: Pt, to: Pt, label: Label, color: Color, dashed: z.boolean().optional() }),
    z.object({ kind: z.literal("arc"), x: X, y: Y, r: z.number().min(1).max(40), label: Label, color: Color, dashed: z.boolean().optional() }),
    z.object({ kind: z.literal("text"), x: X, y: Y, text: z.string().max(60), color: Color }),
  ]);
}
export type DiagramElement = z.infer<ReturnType<typeof DiagramElementSchema>>;

/** Template-specific on-screen data. Keywords and equations only — never the narration. */
export const OnScreenSchemas = {
  title: z.object({ heading: short, subheading: short.optional() }),
  concept: z.object({
    heading: short,
    keywords: z.array(z.string().max(60)).min(1).max(4),
    /** Optional single LaTeX formula shown large. */
    formula: z.string().max(200).optional(),
    analogy: z.string().max(80).optional(),
  }),
  equationSteps: z.object({
    heading: short,
    /** Optional short note per math step (same order as scene.math). */
    stepNotes: z.array(z.string().max(60)).max(6).optional(),
  }),
  graph: z.object({
    heading: short,
    /** Function of x in math.js syntax, e.g. "x^2*sin(x)". Must equal the RHS of the scene's math item. */
    fn: z.string().max(200),
    /** LaTeX label shown next to the curve. */
    label: z.string().max(200),
    xRange: z.tuple([z.number(), z.number()]),
    yRange: z.tuple([z.number(), z.number()]).optional(),
    points: z.array(z.object({ x: z.number(), label: z.string().max(30).optional() })).max(3).optional(),
  }),
  comparison: z.object({
    heading: short,
    left: z.object({ title: z.string().max(40), items: z.array(z.string().max(60)).min(1).max(4) }),
    right: z.object({ title: z.string().max(40), items: z.array(z.string().max(60)).min(1).max(4) }),
  }),
  example: z.object({
    heading: short,
    given: z.array(z.string().max(80)).max(4),
    find: z.string().max(80),
    answer: z.string().max(120).optional(),
  }),
  commonMistake: z.object({
    heading: short,
    wrong: z.string().max(200),
    right: z.string().max(200),
    why: z.string().max(100),
  }),
  recap: z.object({ heading: short, points: z.array(z.string().max(80)).min(1).max(5) }),
  /** Simple labelled drawing on a 100 × 60 canvas (x right, y down). Elements appear in order with the narration. */
  diagram: z.object({
    heading: short,
    elements: z.array(DiagramElementSchema()).min(1).max(10),
    caption: z.string().max(100).optional(),
  }),
} as const;

const sceneBase = {
  id: z.string().min(1).max(40),
  narration: z.string().min(1).max(700),
  math: z.array(MathItemSchema).max(6).default([]),
  durationHintSec: z.number().min(3).max(40),
};

export const SceneSchema = z.discriminatedUnion("template", [
  z.object({ ...sceneBase, template: z.literal("title"), onScreen: OnScreenSchemas.title }),
  z.object({ ...sceneBase, template: z.literal("concept"), onScreen: OnScreenSchemas.concept }),
  z.object({ ...sceneBase, template: z.literal("equationSteps"), onScreen: OnScreenSchemas.equationSteps }),
  z.object({ ...sceneBase, template: z.literal("graph"), onScreen: OnScreenSchemas.graph }),
  z.object({ ...sceneBase, template: z.literal("comparison"), onScreen: OnScreenSchemas.comparison }),
  z.object({ ...sceneBase, template: z.literal("example"), onScreen: OnScreenSchemas.example }),
  z.object({ ...sceneBase, template: z.literal("commonMistake"), onScreen: OnScreenSchemas.commonMistake }),
  z.object({ ...sceneBase, template: z.literal("recap"), onScreen: OnScreenSchemas.recap }),
  z.object({ ...sceneBase, template: z.literal("diagram"), onScreen: OnScreenSchemas.diagram }),
]);
export type Scene = z.infer<typeof SceneSchema>;

/** Lesson header fields, read from the stream before the scenes arrive. */
export const LessonHeaderSchema = z.object({
  title: z.string().min(1).max(120),
  level: LevelSchema,
  subject: SubjectSchema.default("math"),
  assumedMeaning: z.string().min(1).max(200),
  units: z.record(z.string(), z.string().max(30)).optional(),
  visualLimitations: z.string().max(200).optional(),
});
export const PracticeSchema = z.object({ question: z.string().min(1).max(400), answer: z.string().min(1).max(400) });

export const LessonDraftSchema = z
  .object({
    title: z.string().min(1).max(120),
    level: LevelSchema,
    subject: SubjectSchema.default("math"),
    assumedMeaning: z.string().min(1).max(200),
    /** Physics only: unit of each symbol used in math checks, e.g. { "v": "m/s" }. */
    units: z.record(z.string(), z.string().max(30)).optional(),
    /** Set when the topic needs visuals our templates can't draw. */
    visualLimitations: z.string().max(200).optional(),
    scenes: z.array(SceneSchema).min(5).max(8),
    practiceQuestion: z.object({ question: z.string().min(1).max(400), answer: z.string().min(1).max(400) }),
  })
  .superRefine((l, ctx) => {
    // Total duration (60–120s) is normalised after validation rather than
    // rejected here; playback follows the narration anyway.
    const ids = new Set<string>();
    for (const s of l.scenes) {
      if (ids.has(s.id)) ctx.addIssue({ code: "custom", message: `Duplicate scene id ${s.id}`, path: ["scenes"] });
      ids.add(s.id);
      if (s.template === "graph" && s.math.length === 0) {
        ctx.addIssue({ code: "custom", message: `Graph scene ${s.id} needs a math item "y = <fn>"`, path: ["scenes"] });
      }
      if (s.template === "equationSteps" && s.math.length === 0) {
        ctx.addIssue({ code: "custom", message: `equationSteps scene ${s.id} needs math items`, path: ["scenes"] });
      }
    }
  });
export type LessonDraft = z.infer<typeof LessonDraftSchema>;

/* ---------- Plan (outline) ---------- */

/** One line of the outline: what a scene must do, before it is written. */
export const SceneStubSchema = z.object({
  id: z.string().min(1).max(40),
  template: TemplateSchema,
  goal: z.string().min(1).max(200),
  /** Equations the scene must show, in math.js syntax (optional). */
  key_equations: z.array(z.string().min(1).max(200)).max(4).optional(),
  duration_s: z.number().min(3).max(40),
});
export type SceneStub = z.infer<typeof SceneStubSchema>;

/**
 * The fast "plan" call returns only this outline. Scene 1 (the title scene) is
 * written in parallel with the plan, so the outline lists the 4–7 scenes after it.
 */
export const LessonPlanSchema = z
  .object({
    title: z.string().min(1).max(120),
    level: LevelSchema,
    language: z.string().max(20).default("en"),
    subject: SubjectSchema.default("math"),
    assumedMeaning: z.string().min(1).max(200),
    units: z.record(z.string(), z.string().max(30)).optional(),
    visualLimitations: z.string().max(200).optional(),
    scenes: z.array(SceneStubSchema).min(4).max(7),
    practiceQuestion: PracticeSchema,
  })
  .superRefine((p, ctx) => {
    const ids = new Set<string>(["s1"]);
    for (const s of p.scenes) {
      if (ids.has(s.id)) ctx.addIssue({ code: "custom", message: `Duplicate or reserved scene id ${s.id} (s1 is the title scene)`, path: ["scenes"] });
      ids.add(s.id);
    }
  });
export type LessonPlan = z.infer<typeof LessonPlanSchema>;

/**
 * Validates one drafted scene against its stub: the normal SceneSchema plus the
 * per-scene rules LessonDraftSchema applies to a whole lesson (stricter, never looser).
 */
export function sceneForStub(stub: Pick<SceneStub, "id" | "template">) {
  return SceneSchema.superRefine((s, ctx) => {
    if (s.template !== stub.template) {
      ctx.addIssue({ code: "custom", message: `template must be "${stub.template}" (got "${s.template}")`, path: ["template"] });
    }
    if (s.template === "graph" && s.math.length === 0) {
      ctx.addIssue({ code: "custom", message: `Graph scene needs a math item "y = <fn>"`, path: ["math"] });
    }
    if (s.template === "equationSteps" && s.math.length === 0) {
      ctx.addIssue({ code: "custom", message: `equationSteps scene needs math items`, path: ["math"] });
    }
  });
}

/* ---------- Verification results attached by the checkers ---------- */

/** verified = proven by algebra; units-ok = physics law with matching units; reviewed = definition (not provable); unverified = failed or unreadable. */
export type StepStatus = "verified" | "unverified" | "units-ok" | "reviewed";
export interface StepResult {
  status: StepStatus;
  /** Which checks ran and what they said — shown in the badge tooltip. */
  details: string[];
  errors: string[];
}
export type SceneBadge = "verified" | "reviewed" | "unverified";
export interface SceneVerification {
  badge: SceneBadge;
  steps: StepResult[];
  /** Human-readable problems that remain after repair (empty when fine). */
  issues: string[];
  repairAttempts: number;
}

export type VerifiedScene = Scene & { verification: SceneVerification };

export interface Lesson extends Omit<LessonDraft, "scenes"> {
  id: string;
  doubt: string;
  language: string;
  createdAt: string;
  scenes: VerifiedScene[];
  /** True when produced by the offline demo provider, not a real LLM. */
  demo?: boolean;
}

/* ---------- Clarify ---------- */

export const ClarifyResultSchema = z.object({
  status: z.enum(["clear", "ambiguous"]),
  /** Most likely meaning, phrased as a short topic ("Derivatives in calculus"). */
  mostLikely: z.string().min(1).max(120),
  /** 2–4 options when ambiguous; empty when clear. */
  options: z.array(z.string().min(1).max(80)).max(4).default([]),
  subject: SubjectSchema.default("math"),
  /** Short canonical topic used for the cache key, e.g. "derivative of x^2 sin x". */
  canonicalTopic: z.string().min(1).max(120),
});
export type ClarifyResult = z.infer<typeof ClarifyResultSchema>;

/* ---------- Reviewer ---------- */

export const ReviewSchema = z.object({
  pass: z.boolean(),
  issues: z
    .array(
      z.object({
        sceneId: z.string(),
        kind: z.enum(["wrong-definition", "skipped-step", "confusing-analogy", "level-mismatch", "other"]),
        problem: z.string().max(300),
      }),
    )
    .default([]),
});
export type Review = z.infer<typeof ReviewSchema>;
