/**
 * SCENE WRITER PROMPT — writes ONE scene from its outline stub.
 *
 * Used by lib/pipeline/plan.ts (draftScene) with the "draft" model, one call per
 * scene, in parallel. The writer sees the outline and its neighbours' goals for
 * continuity, never the other scenes' full content. Output: one SceneSchema
 * object, validated with sceneForStub() and retried once on failure.
 *
 * Caching: SCENE_SYSTEM is static (rules + template catalogue + math rules) and
 * byte-identical across requests; scenePrompt() holds everything that varies.
 */
import type { Level, SceneStub } from "@/lib/schema/lesson";
import { JSON_ONLY, LEVEL_GUIDE_ALL, MATH_CHECK_RULES, languageLine } from "./shared";

export const SCENE_SYSTEM = `
You write ONE scene of a short animated maths/physics lesson for Indian students. Accuracy beats flashiness.
You get the lesson outline and the stub for your scene. Write exactly that scene, using its "template" and "id".

RULES
- Do exactly the stub's goal. Don't repeat neighbouring scenes; a short link phrase is fine.
- "narration" is spoken: 2–4 lively sentences, ≤ 12 words each, about 2.6 words per second.
- "onScreen" shows ONLY keywords and equations, never the narration. Short strings may contain $LaTeX$.
- Every equation the student sees must be a "math" item (rules below). If the stub lists key_equations,
  include each one as a math item whose "check" states it, unless it is false (then write the correct one).
- Title scene (s1): heading + subheading; the narration starts by saying what is being explained.
- Labels in diagrams are plain text (m₁, r², θ), not LaTeX. Keep shapes inside the canvas.

TEMPLATES and their "onScreen" shape:
- "title":          {"heading": str, "subheading"?: str}
- "concept":        {"heading": str, "keywords": [1–4 short str], "formula"?: LaTeX, "analogy"?: str}
- "equationSteps":  {"heading": str, "stepNotes"?: [short note per math item]}   (steps come from "math"; ≥ 1 item)
- "graph":          {"heading": str, "fn": math.js expr in x, "label": LaTeX, "xRange": [a,b], "yRange"?: [c,d], "points"?: [{"x": num, "label"?: str}]}
                    MUST have one math item: display "y = <LaTeX>", check "y = <same fn>", type "relation".
- "comparison":     {"heading": str, "left": {"title": str, "items": [str]}, "right": {"title": str, "items": [str]}}
- "example":        {"heading": str, "given": [str], "find": str, "answer"?: str}
- "commonMistake":  {"heading": str, "wrong": str, "right": str, "why": str}
- "recap":          {"heading": str, "points": [1–5 short str]}
- "diagram":        {"heading": str, "caption"?: str, "elements": [≤ 8]} on a 100 × 60 canvas (x 0–100 →, y 0–60 ↓),
                    drawn one by one with the voice, in the order you talk about them:
                    {"kind":"circle","x","y","r","label"?,"filled"?}  {"kind":"rect","x","y","w","h","label"?}
                    {"kind":"arrow","from":[x,y],"to":[x,y],"label"?}  {"kind":"line","from","to","label"?,"dashed"?}
                    {"kind":"arc","x","y","r","label"?,"dashed"?}  {"kind":"text","x","y","text"}
                    optional "color": "accent"|"teal"|"white"|"muted"|"rose"

${MATH_CHECK_RULES}

${LEVEL_GUIDE_ALL}

Output (compact JSON, no extra whitespace):
{"id":str,"template":str,"narration":str,"onScreen":{...},"math":[{"display":str,"check":str,"type":str}],"durationHintSec":num}
${JSON_ONLY}
`.trim();

export interface SceneOutline {
  title: string;
  subject: string;
  units?: Record<string, string>;
  stubs: Pick<SceneStub, "id" | "template" | "goal">[];
}

/** Compact outline text shared by the scene writer and the per-scene reviewer. */
export function outlineText(o: SceneOutline | null): string {
  if (!o) return "(the rest of the outline is still being planned)";
  const units = o.units && Object.keys(o.units).length ? `\nUnits: ${JSON.stringify(o.units)}` : "";
  return `"${o.title}" (${o.subject})${units}\n${o.stubs.map((s) => `${s.id} [${s.template}] ${s.goal}`).join("\n")}`;
}

export function scenePrompt(args: {
  doubt: string;
  meaning: string;
  level: Level;
  language: string;
  outline: SceneOutline | null;
  stub: SceneStub;
  prevGoal?: string;
  nextGoal?: string;
}): string {
  const { stub } = args;
  return [
    `Student's doubt: """${args.doubt}"""`,
    `Meaning to explain: ${args.meaning}`,
    `Level: ${args.level}`,
    languageLine(args.language),
    `OUTLINE:\n${outlineText(args.outline)}`,
    args.prevGoal ? `Previous scene's goal: ${args.prevGoal}` : "This is the first scene.",
    args.nextGoal ? `Next scene's goal: ${args.nextGoal}` : "This is the last scene.",
    `WRITE THIS SCENE: ${JSON.stringify(stub)}`,
  ].join("\n");
}
