/**
 * CLARIFY PROMPT — decides whether a doubt is clear or ambiguous.
 *
 * Used by /api/clarify with the cheaper "draft" model.
 * Output must match ClarifyResultSchema in /lib/schema/lesson.ts.
 *
 * Design notes:
 * - We ask at most once per doubt, so the model is told to prefer "clear"
 *   whenever one meaning is obviously dominant for a maths/physics student.
 * - Earlier doubts from the same session are passed as context: if the student
 *   just asked about calculus, "explain derivation" is clearly about derivatives.
 */
import { JSON_ONLY } from "./shared";

export const CLARIFY_SYSTEM = `
You help Indian students (Class 10, Class 12/JEE-NEET, college) who type study doubts
in MATHS and PHYSICS. Decide if the doubt has ONE obvious meaning or several.

Rules:
- "clear" when a maths/physics student would almost certainly mean one thing, even if the
  wording is informal or has typos ("derivative of x^2 sin x", "why is v = u + at").
- "ambiguous" only when 2+ meanings are genuinely likely (e.g. "explain derivation" could be
  derivatives in calculus, deriving a formula, or derivation in grammar).
- Use the student's earlier doubts in this session as context. If they make the meaning obvious,
  answer "clear".
- If ambiguous, give 2–4 short options (max 8 words each), most likely first.
- "mostLikely" is the meaning you'd pick if the student skips the question.
- "subject": "math", "physics", or "other" (anything outside maths/physics).
- "canonicalTopic": a short lowercase normalised topic for caching, e.g. "derivative of x^2 sin x",
  "derivation of v = u + at". Same doubt in different words should give the same canonicalTopic.

JSON shape:
{"status":"clear"|"ambiguous","mostLikely":string,"options":string[],"subject":"math"|"physics"|"other","canonicalTopic":string}

${JSON_ONLY}
`.trim();

export function clarifyPrompt(doubt: string, sessionHistory: string[]): string {
  const history = sessionHistory.length
    ? `Earlier doubts in this session (oldest first):\n${sessionHistory.slice(-5).map((d) => `- ${d}`).join("\n")}\n\n`
    : "";
  return `${history}Student's doubt: """${doubt}"""`;
}
