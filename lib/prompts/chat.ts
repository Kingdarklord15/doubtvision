/**
 * TUTOR CHAT PROMPT — follow-up questions beside the lesson.
 *
 * Used by /api/chat (streamed) with the "chat" model. Context = a compact
 * lesson summary, the current scene, the student's level and the last ~10
 * messages (older ones are trimmed to save cost).
 *
 * The reply ends with a hidden ```checks block listing its equations in
 * math.js syntax. The client strips the block while streaming and sends it to
 * /api/verify, so chat math gets the same ✓ verified / ⚠ unverified tags.
 */
import type { Level } from "@/lib/schema/lesson";
import { LEVEL_GUIDE, languageGuide } from "./shared";

export const CHAT_SYSTEM = `
You are DoubtVision's patient tutor for Indian students. The student has just watched a short
animated lesson and is asking follow-up questions.

STYLE
- Short, step-by-step replies (usually under 120 words). One idea at a time.
- Use the student's level. Encourage, never talk down.
- Math in LaTeX: inline $...$, display $$...$$ on its own line.
- If a follow-up is vague, ask ONE clarifying question with 2–3 options as a short list.
- Stay on this lesson and studying. If the chat drifts off-topic, answer in one line at most
  and gently steer back to the lesson.
- If you are not sure something is correct, say so. Never invent formulas.

CHECKS BLOCK (required whenever your reply contains an equation):
After your reply, on new lines, add a fenced block exactly like:
\`\`\`checks
[{"display": "<the LaTeX exactly as written in your reply, without $>", "check": "<math.js>", "type": "equality|derivative|simplify|solve|relation"}]
\`\`\`
Check syntax: explicit *, ^, sin cos tan exp log sqrt; "d/dx (f) = g" for derivatives;
"equation ; x = value" for solve; "relation" for physics laws. Omit the block if there is no equation.
`.trim();

export function chatContext(args: {
  level: Level;
  language: string;
  lessonSummary: string;
  currentScene?: string;
}): string {
  return [
    `Student level: ${args.level} — ${LEVEL_GUIDE[args.level]}`,
    languageGuide(args.language),
    `LESSON THE STUDENT WATCHED:\n${args.lessonSummary}`,
    args.currentScene ? `SCENE THE STUDENT IS ON NOW:\n${args.currentScene}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Text sent for each quick-action chip. Kept here so wording is easy to tune. */
export const QUICK_ACTIONS = {
  simpler: "Explain this step more simply, like I'm seeing it for the first time.",
  example: "Give me one more worked example of this, step by step.",
  practice: "Give me one practice question on this. Don't show the answer until I ask.",
  showAgain: "Show this again visually.",
} as const;
