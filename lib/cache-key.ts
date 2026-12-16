/**
 * Normalised cache key: the same meaning + level + language always maps to the
 * same lesson id, so repeat doubts are instant and cost nothing.
 */
import { createHash } from "node:crypto";

const FILLER = new Set([
  "please",
  "pls",
  "plz",
  "explain",
  "me",
  "the",
  "a",
  "an",
  "what",
  "is",
  "are",
  "why",
  "how",
  "does",
  "do",
  "i",
  "dont",
  "don't",
  "understand",
  "can",
  "you",
  "tell",
  "about",
  "of",
  "to",
  "in",
  "sir",
  "maam",
  "mam",
]);

export function normaliseTopic(s: string): string {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/[“”"'`?!.,:;]+/g, " ")
    .replace(/\s*([=+\-*/^()])\s*/g, "$1")
    .split(/\s+/)
    .filter((w) => w && !FILLER.has(w))
    .join(" ")
    .trim();
}

export function lessonKey(topic: string, level: string, language: string): string {
  const norm = `${normaliseTopic(topic)}|${level}|${language}`;
  return createHash("sha256").update(norm).digest("hex").slice(0, 16);
}
