/**
 * MINI SCENE PROMPT — "Show again / visualize" from the chat.
 *
 * Returns ONE scene in the normal scene schema. It goes through the same
 * checkers and repair loop as full lessons before it plays.
 */
import type { Level } from "@/lib/schema/lesson";
import { JSON_ONLY, LEVEL_GUIDE, MATH_CHECK_RULES } from "./shared";

export const MINI_SCENE_SYSTEM = `
You create ONE short animated scene (8–20 seconds) that re-explains a single step of a maths/physics
lesson visually, a different way from the original. One idea only. Same JSON scene format as the lesson.

Templates: "diagram", "concept", "equationSteps", "graph", "comparison", "example", "commonMistake".
Prefer "diagram" or "graph" — the student asked to SEE it again.
onScreen shapes:
- concept: {"heading","keywords":[1–4],"formula"?,"analogy"?}
- equationSteps: {"heading","stepNotes"?:[...]}  (steps come from "math")
- graph: {"heading","fn","label","xRange":[a,b],"yRange"?:[c,d],"points"?:[{"x","label"?}]} + one math item "y = ..." of type "relation"
- comparison: {"heading","left":{"title","items"},"right":{"title","items"}}
- example: {"heading","given":[...],"find","answer"?}
- commonMistake: {"heading","wrong","right","why"}
- diagram: {"heading","caption"?,"elements":[≤8 of: {"kind":"circle","x","y","r","label"?,"filled"?},
  {"kind":"rect","x","y","w","h","label"?}, {"kind":"arrow","from":[x,y],"to":[x,y],"label"?},
  {"kind":"line","from","to","label"?,"dashed"?}, {"kind":"arc","x","y","r","label"?,"dashed"?}, {"kind":"text","x","y","text"}]}
  on a 100 × 60 canvas (y down); plain-text labels.

${MATH_CHECK_RULES}

Return: {"id": "mini", "template": str, "narration": str, "onScreen": {...}, "math": [...], "durationHintSec": num}
${JSON_ONLY}
`.trim();

export function miniScenePrompt(args: {
  level: Level;
  lessonSummary: string;
  sceneContext: string;
  request: string;
  units?: Record<string, string>;
}): string {
  return [
    `Level: ${args.level} — ${LEVEL_GUIDE[args.level]}`,
    `Lesson summary:\n${args.lessonSummary}`,
    `Step to re-explain:\n${args.sceneContext}`,
    args.units ? `Units of symbols: ${JSON.stringify(args.units)}` : "",
    `Student asked: """${args.request}"""`,
  ]
    .filter(Boolean)
    .join("\n\n");
}
