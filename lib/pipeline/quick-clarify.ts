/**
 * A doubt with a formula in it ("derivative of x^2 sin x", "why is v = u + at",
 * "balance H2 + O2") has one obvious meaning. We can start the lesson at once,
 * without asking the AI what the student meant.
 */
import { normaliseTopic } from "@/lib/cache-key";
import type { ClarifyResult } from "@/lib/schema/lesson";

const FORMULA = [
  /[a-z0-9)]\s*(\^|²|³)/i, // x^2, t³
  /\b(sin|cos|tan|cot|sec|log|ln|sqrt)\s*\(?\s*[\dxytθπ]/i, // sin x, log(2)
  /\bd[a-z]?\s*\/\s*d[a-z]\b/i, // dy/dx
  /[∫√∑]/,
  /\b[a-z]\w{0,2}\s*=\s*[-(\da-z]/i, // v = u + at
  /\b([A-Z][a-z]?\d*)+\s*(\+|→|->)\s*\d*\s*[A-Z]/, // H2 + O2, CaCO3 -> CaO
];

/** Returns null when the doubt has no formula, meaning: ask the AI. */
export function quickClarify(doubt: string): ClarifyResult | null {
  const d = doubt.trim();
  if (!FORMULA.some((pattern) => pattern.test(d))) return null;
  return {
    status: "clear",
    mostLikely: d.slice(0, 120),
    options: [],
    subject: "science", // only says "this is in scope"; the lesson writer picks the exact subject
    canonicalTopic: (normaliseTopic(d) || d).slice(0, 120),
  };
}
