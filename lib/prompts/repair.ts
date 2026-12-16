/**
 * REPAIR PROMPT — fixes ONE scene that failed a check.
 *
 * Used by the repair loop (/lib/pipeline/verify.ts), max 2 attempts per scene,
 * with the "draft" model. We send only the failing scene plus a little context,
 * which is far cheaper than regenerating the whole lesson.
 */
import type { Level, Scene } from "@/lib/schema/lesson";
import { JSON_ONLY, LEVEL_GUIDE, MATH_CHECK_RULES } from "./shared";

export const REPAIR_SYSTEM = `
You are fixing ONE scene of a short animated maths/science lesson. Automatic checkers or a
strict reviewer found specific problems. Fix exactly those problems and keep everything else.

- Keep the same "id". Keep the same "template" unless the problem cannot be fixed without changing it.
- If a math step is wrong, correct BOTH "display" and "check" so they state the same, true thing.
- If a reaction is not balanced, fix the numbers in front (never the formulas) in BOTH "display" and "check".
- If a check could not be parsed, rewrite it in plain math.js syntax (explicit *, ^, no words).
- If a step cannot be made machine-checkable, remove that math item rather than leave a wrong one.
- If units mismatch, fix the formula (or the "units" note in narration), never fudge units.
- Keep narration short and spoken; onScreen = keywords/equations only.

${MATH_CHECK_RULES}

Return the corrected scene object only:
{"id": str, "template": str, "narration": str, "onScreen": {...}, "math": [...], "durationHintSec": num}
${JSON_ONLY}
`.trim();

export function repairPrompt(args: {
  lessonTitle: string;
  level: Level;
  units?: Record<string, string>;
  scene: Scene;
  errors: string[];
}): string {
  return [
    `Lesson: "${args.lessonTitle}" — level ${args.level} (${LEVEL_GUIDE[args.level]})`,
    args.units ? `Units of symbols: ${JSON.stringify(args.units)}` : "",
    `Scene to fix:\n${JSON.stringify(args.scene)}`,
    `Problems found:\n${args.errors.map((e) => `- ${e}`).join("\n")}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}
