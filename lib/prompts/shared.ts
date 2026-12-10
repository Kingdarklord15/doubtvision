/**
 * Shared prompt fragments used by several prompts.
 *
 * Keep these short: every token here is paid for on every request.
 *
 * PROMPT CACHING: every *_SYSTEM prompt is a constant built only from these
 * fragments, so it is byte-identical across requests and sits first in the
 * request. Everything that varies (doubt, level, language, outline, scene) goes
 * in the per-request prompt, at the end, most-shared parts first. Providers
 * cache that stable prefix (Anthropic via cache_control, set in lib/llm/provider.ts;
 * OpenAI and Gemini automatically). Never interpolate per-request values into a
 * *_SYSTEM constant.
 */
import type { Level } from "@/lib/schema/lesson";

/** How to pitch vocabulary and depth for each level (Indian curriculum). */
export const LEVEL_GUIDE: Record<Level, string> = {
  class10:
    "Class 10 (CBSE/ICSE/State boards). Everyday words, no calculus, numbers before symbols, " +
    "relate to NCERT Class 10 topics. Define every symbol the first time you use it.",
  class12:
    "Class 12 / JEE / NEET. NCERT Class 11–12 vocabulary, standard notation, " +
    "calculus allowed, mention exam-relevant shortcuts and traps.",
  college:
    "First/second-year college (B.Sc./B.Tech.). Precise definitions, formal notation, " +
    "limits and proofs where useful, but still intuition first.",
};

/**
 * All level guides in one static block. Prompts that put this in their (cached)
 * system text only need "Level: class12" in the variable part.
 */
export const LEVEL_GUIDE_ALL = `LEVELS (match vocabulary and depth to the requested level):
${(Object.keys(LEVEL_GUIDE) as Level[]).map((l) => `- ${l}: ${LEVEL_GUIDE[l]}`).join("\n")}`;

export const LEVEL_LABEL: Record<Level, string> = {
  class10: "Class 10",
  class12: "Class 12 / JEE",
  college: "College",
};

/**
 * Language hook for later Hindi/Hinglish support. Only "en" is enabled today;
 * adding a language means adding a line here and a UI option.
 */
export const LANGUAGE_GUIDE: Record<string, string> = {
  en: "Write all narration and on-screen text in clear, simple Indian English.",
  // hi: "Write narration in simple Hindi (Devanagari). Keep math notation and on-screen equations in standard symbols.",
  // hinglish: "Write narration in Hinglish (Hindi in Latin script mixed with English terms), as Indian teachers speak.",
};

export function languageGuide(lang: string): string {
  return LANGUAGE_GUIDE[lang] ?? LANGUAGE_GUIDE.en;
}

/** One-line language instruction for the variable part of a prompt. */
export function languageLine(lang: string): string {
  return `Language: ${lang}. ${languageGuide(lang)}`;
}

/**
 * The rules that make math machine-checkable. The checkers in /lib/checkers
 * parse exactly this syntax, so change both together.
 */
export const MATH_CHECK_RULES = `
MATH ITEMS (the "math" array) — every equation a student sees must be machine-checkable:
- "display": LaTeX for the student. Use simple LaTeX only: \\frac{}{}, ^{}, \\sqrt{}, \\sin, \\cos, \\tan, \\ln, \\cdot, \\pi, \\theta.
  Write multiplication of letters with a space or \\cdot (e.g. "u + a t" or "u + a\\cdot t"). Use v_0 style subscripts.
  Do NOT put words or \\text{} inside display math, except units after a number.
- "check": the SAME statement in math.js syntax: explicit * for multiplication, ^ for powers,
  sin cos tan exp log(=natural log) sqrt abs, pi, e. Subscripted names drop the underscore (v_0 -> v0).
- "type":
  - "equality": an identity, true for ALL values of its variables. check: "LHS = RHS".
    Chains are fine in display (a = b = c) but check must be "first = last".
  - "simplify": like equality, RHS is the simplified form. check: "LHS = RHS".
  - "derivative": check: "d/dx (f) = g" meaning g is the derivative of f. Display e.g. "\\frac{d}{dx}\\left(x^{2}\\sin x\\right) = 2x\\sin x + x^{2}\\cos x".
  - "solve": substituting a solution or rearrangement. check: "equation ; var = value-or-expression".
    Examples: "2*x + 3 = 7 ; x = 2"   or   "a = (v - u)/t ; v = u + a*t". Display shows the result, e.g. "v = u + a t".
  - "relation": a physics law or definition that cannot be proven by algebra (e.g. "v = u + a*t", "F = m*a").
    It is units-checked only. Use it for physics formulas.
- Only include steps that are pure math. Never invent a check you are unsure of; leave it out instead.
`.trim();

/** The scene templates and their "onScreen" shapes (scene writer + fallback lesson writer). */
export const TEMPLATE_CATALOGUE = `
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
`.trim();

/** Strict JSON reminder appended to every JSON-producing prompt (compact output = fewer output tokens). */
export const JSON_ONLY =
  "Return ONLY valid, compact JSON (no spaces or line breaks between tokens). No markdown fences, no comments, no trailing commas, no text before or after.";
