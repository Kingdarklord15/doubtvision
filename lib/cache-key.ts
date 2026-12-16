/**
 * Normalised cache key: the same meaning + level + language always maps to the
 * same lesson id, so repeat doubts are instant and cost nothing.
 */
import { createHash } from "node:crypto";

const FILLER = new Set([
  "please", "pls", "plz", "kindly", "explain", "me", "the", "a", "an", "what", "whats", "is", "are", "why", "how", "does", "do",
  "i", "dont", "don't", "understand", "can", "could", "you", "tell", "about", "of", "to", "in", "sir", "maam", "mam",
  "my", "doubt", "help", "with", "find", "calculate", "evaluate", "show", "give",
]);

const FN = "sin|cos|tan|cot|sec|cosec|csc|log|ln|exp|sqrt";

/**
 * Normalises a doubt/topic so trivially different phrasings share a cache key:
 * lowercase, filler words dropped, and maths written one way
 * (x² → x^2, sinx / sin(x) → sin x, × → *, − → -, 2*x → 2x, "^ 2" → "^2").
 */
export function normaliseTopic(s: string): string {
  return s
    .replace(/²/g, "^2") // before NFKC, which would turn "x²" into "x2"
    .replace(/³/g, "^3")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[×·]/g, "*")
    .replace(/[−–—]/g, "-")
    .replace(/÷/g, "/")
    .replace(/[“”"'`?!.,:;]+/g, " ")
    .replace(new RegExp(`\\b(${FN})\\s*\\(\\s*([a-z0-9θ])\\s*\\)`, "g"), "$1 $2") // sin(x) → sin x
    .replace(new RegExp(`\\b(${FN})([a-zθ0-9])(?![a-z])`, "g"), "$1 $2") // sinx → sin x
    .replace(/\s*\*\s*/g, " ") // explicit × = implicit multiplication: "x^2 * sin x" ≡ "x^2 sin x"
    .replace(/(?<![\^\d.a-z])(\d+) ([a-z])/g, "$1$2") // "2 x" → "2x" (not "x^2 sin" or "x2 sin")
    .replace(/\s*([=+\-/^()])\s*/g, "$1")
    .split(/\s+/)
    .filter((w) => w && !FILLER.has(w))
    .join(" ")
    .trim();
}

export function lessonKey(topic: string, level: string, language: string): string {
  const norm = `${normaliseTopic(topic)}|${level}|${language}`;
  return createHash("sha256").update(norm).digest("hex").slice(0, 16);
}
