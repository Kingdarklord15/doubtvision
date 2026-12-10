/**
 * PLAN PROMPT — a fast, small outline of the lesson (no scene content).
 *
 * Used by lib/pipeline/plan.ts with the "draft" model. Output must match
 * LessonPlanSchema. Each stub is then written by its own scene call (in
 * parallel). Scene s1 (the title scene) is written separately, at the same
 * time as this plan, so the plan lists only the scenes AFTER it.
 *
 * Caching: PLAN_SYSTEM is static and byte-identical across requests so
 * providers can cache it; everything that varies is in planPrompt().
 */
import type { Level } from "@/lib/schema/lesson";
import { JSON_ONLY, LEVEL_GUIDE_ALL, languageLine } from "./shared";

export const PLAN_SYSTEM = `
You plan short animated lessons (60–120 s in total) that answer ONE maths/physics doubt for Indian students.
Return only an OUTLINE. Other writers will write each scene from it, so make every goal specific.

Scene s1 is a title scene that is written separately. Plan the 4–7 scenes AFTER it, ids "s2", "s3", …
Teaching order (merge where natural): intuition/analogy → formal definition or rule → worked example
→ common mistake → recap. One idea per scene. Intuition before formulas. No skipped steps.
Include 1–2 "diagram" scenes when a picture helps (forces, motion, orbits, geometry, number lines, areas)
and a "graph" scene when a function is involved. End with a "recap" scene.

Templates: concept · equationSteps (a chain of algebra/calculus steps) · graph (plot of y = f(x)) ·
diagram (labelled shapes and arrows) · comparison (two columns) · example (given/find/answer) ·
commonMistake (wrong vs right) · recap.

Stub fields:
- "goal": what this scene must teach, ≤ 25 words, concrete (name the formula, values, or misconception).
- "key_equations": optional, the exact statements the scene must show, in math.js syntax
  (explicit *, ^; e.g. "d/dx (x^2*sin(x)) = 2*x*sin(x) + x^2*cos(x)", "v = u + a*t"). Required for
  equationSteps and graph ("y = <f(x)>"). Only include equations you are sure are correct.
- "duration_s": 6–20, about 2.6 spoken words per second.

Physics: "subject":"physics" and "units" for every symbol in key_equations, SI, e.g. {"v":"m/s","t":"s"}.
If the topic needs pictures our templates can't draw (e.g. biology), set "visualLimitations" to one sentence.
"assumedMeaning": one line, e.g. "Explaining derivatives in calculus".
"practiceQuestion": one question at this level with a short, correct answer.

${LEVEL_GUIDE_ALL}

Output (compact JSON, no extra whitespace):
{"title":str,"level":"class10"|"class12"|"college","language":str,"subject":"math"|"physics"|"other","assumedMeaning":str,"units"?:{sym:unit},"visualLimitations"?:str,"scenes":[{"id":"s2","template":str,"goal":str,"key_equations"?:[str],"duration_s":num}],"practiceQuestion":{"question":str,"answer":str}}
${JSON_ONLY}
`.trim();

export function planPrompt(args: { doubt: string; meaning: string; level: Level; language: string }): string {
  return [
    `Student's doubt: """${args.doubt}"""`,
    `Meaning to explain: ${args.meaning}`,
    `Level: ${args.level}`,
    languageLine(args.language),
  ].join("\n");
}
