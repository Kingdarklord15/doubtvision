/**
 * Deterministic clarify shortcut: decides "clear" WITHOUT an LLM call when the
 * doubt obviously has one meaning for a maths/physics student:
 *   - it contains a math expression (x^2, sin x, d/dx, a = b, 2x + 3, ∫ …), or
 *   - it names a well-known formula/law/rule ("v = u + at", "Newton's second law",
 *     "integration by parts", "quadratic formula", …).
 * Anything else (e.g. "explain derivation") still goes to the clarify model.
 * The cached-lesson shortcut lives in lib/pipeline/clarify.ts (it needs the store).
 *
 * Pure and dependency-free, so /api/clarify can use it without loading math.js.
 */
import { normaliseTopic } from "@/lib/cache-key";
import type { ClarifyResult, Subject } from "@/lib/schema/lesson";

const FN = "(?:sin|cos|tan|sec|cosec|csc|cot|log|ln|exp|sqrt)";

/** Signals of a concrete math expression. */
const MATH_PATTERNS: RegExp[] = [
  /[a-z0-9)\]]\s*\^\s*[a-z0-9(\-]/i, // powers: x^2, (a+b)^2
  /[a-z0-9]\s*[²³⁴]/i, // x², t³
  // sin x, sinx, log(x), sqrt 2 — but not words that merely start with a function name ("explain")
  new RegExp(`\\b${FN}(?:\\s*\\(|\\s+[a-zθπ0-9]|[a-zθπ0-9](?![a-z]))`, "i"),
  /\bd\s*\/\s*d[a-z]\b|\bd[a-z]\s*\/\s*d[a-z]\b/i, // d/dx, dy/dx
  /∫|∑|√|\blim(?:it)?\s*[a-z]?\s*(?:→|->)/i, // integral, sum, root, limit
  /\b[a-z]\w{0,3}\s*=\s*[-a-z0-9(]/i, // an equation: v = u + at, y = 2x
  /\d\s*[a-z]\s*[-+*/]\s*\d/i, // 2x + 3, 3x - 1
  /\d\s*[-+*/^]\s*\d/, // 12 * 7, 2^10
  /[a-z]\s*\/\s*[a-z0-9]\b/i, // a/b, x/2
];

/** Well-known named formulas, laws and rules (a doubt naming one is clear). */
const KNOWN: { re: RegExp; subject: Subject }[] = [
  { re: /newton'?s?\s+(first|second|third|1st|2nd|3rd)\s+law|laws?\s+of\s+motion|equations?\s+of\s+motion/i, subject: "physics" },
  { re: /\b(law of (universal )?gravitation|coulomb'?s law|ohm'?s law|snell'?s law|hooke'?s law|boyle'?s law|charles'?s? law|ideal gas law|kepler'?s law|faraday'?s law|lenz'?s law|bernoulli'?s (principle|equation)|archimedes'?s? principle|pascal'?s law)\b/i, subject: "physics" },
  { re: /\b(projectile motion|simple harmonic motion|work[- ]energy theorem|conservation of (energy|momentum)|kinetic energy|potential energy|centripetal (force|acceleration)|terminal velocity|escape velocity|uniform circular motion|free fall)\b/i, subject: "physics" },
  { re: /\b(quadratic formula|pythagoras|pythagorean theorem|binomial theorem|product rule|quotient rule|chain rule|integration by parts|integration by substitution|l'?h[oô]pital'?s? rule|first principles?|fundamental theorem of calculus|euler'?s formula|de moivre'?s theorem|heron'?s formula|section formula|distance formula|midpoint formula|remainder theorem|factor theorem|arithmetic progression|geometric progression|sum of (an? )?(ap|gp)|completing the square|sine rule|cosine rule|law of sines|law of cosines)\b/i, subject: "math" },
  { re: /\b(derivative|differentiat\w*|integral|integrat\w*|limit) of\s+\S+/i, subject: "math" },
  { re: /\bsolve\s+(an?\s+|the\s+)?(quadratic|linear|simultaneous|cubic|equation|for)\b/i, subject: "math" },
];

const PHYSICS_WORDS =
  /\b(velocity|acceleration|force|newton|momentum|energy|motion|gravity|gravitation|friction|current|voltage|resistance|charge|field|wave|frequency|pressure|torque|projectile|mass|power|work done|displacement|speed)\b|\bv\s*=\s*u/i;

export function guessSubject(doubt: string): Subject {
  return PHYSICS_WORDS.test(doubt) ? "physics" : "math";
}

export function hasMathExpression(doubt: string): boolean {
  return MATH_PATTERNS.some((re) => re.test(doubt));
}

export function knownFormula(doubt: string): { subject: Subject } | null {
  const hit = KNOWN.find((k) => k.re.test(doubt));
  return hit ? { subject: hit.subject } : null;
}

/**
 * Returns a "clear" result when the doubt is unambiguous by inspection, else null
 * (meaning: ask the clarify model).
 */
export function quickClarify(doubt: string): ClarifyResult | null {
  const d = doubt.trim();
  if (d.length < 3) return null;
  const known = knownFormula(d);
  if (!known && !hasMathExpression(d)) return null;
  const canonical = normaliseTopic(d).slice(0, 120) || d.toLowerCase().slice(0, 120);
  return {
    status: "clear",
    mostLikely: d.slice(0, 120),
    options: [],
    subject: known?.subject ?? guessSubject(d),
    canonicalTopic: canonical,
  };
}
