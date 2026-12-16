/** Shared math.js instance and helpers for the checkers. */
import { all, create, type MathNode } from "mathjs";

export const math = create(all, {});

/**
 * Small bounded memo for pure string → value functions (parse, derivative,
 * simplify). The checkers parse the same strings many times per scene (check,
 * display, units, graph), and results are deterministic, so one shared cache
 * is safe across requests. Errors are not cached.
 */
export function memoString<R>(fn: (s: string) => R, max = 4000): (s: string) => R {
  const cache = new Map<string, R>();
  return (s: string) => {
    const hit = cache.get(s);
    if (hit !== undefined) return hit;
    const v = fn(s);
    if (cache.size >= max) cache.delete(cache.keys().next().value as string);
    cache.set(s, v);
    return v;
  };
}

/** math.parse, memoised. math.js nodes are not mutated by the checkers (transform/simplify return new trees). */
export const parse = memoString((s) => math.parse(s));

const derivativeMemo = memoString((key) => {
  const i = key.indexOf("\u0000");
  return math.derivative(key.slice(i + 1), key.slice(0, i)).toString();
});
/** d/dv of f as a string, memoised. */
export function derivativeText(f: string, v: string): string {
  return derivativeMemo(`${v}\u0000${f}`);
}

export const CONSTANTS = new Set(["pi", "e", "E", "PI", "tau", "phi", "i", "Infinity", "NaN"]);
export const FUNCTIONS = new Set([
  "sin", "cos", "tan", "sec", "csc", "cot", "asin", "acos", "atan", "sinh", "cosh", "tanh",
  "log", "log10", "log2", "exp", "sqrt", "nthRoot", "abs", "cbrt",
]);

/** Free variables of an expression (excludes function names and constants). */
export function freeSymbols(node: MathNode): Set<string> {
  const out = new Set<string>();
  node.traverse((n, path, parent) => {
    if ((n as { isSymbolNode?: boolean }).isSymbolNode) {
      const name = (n as unknown as { name: string }).name;
      const isFnName = parent && (parent as { isFunctionNode?: boolean }).isFunctionNode && path === "fn";
      if (!isFnName && !CONSTANTS.has(name)) out.add(name);
    }
  });
  return out;
}

/** Splits "a = b = c" at top-level "=" (ignores "==", "<=", ">=", "!="). */
export function splitEquals(s: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let cur = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "(" || c === "{" || c === "[") depth++;
    if (c === ")" || c === "}" || c === "]") depth--;
    const prev = s[i - 1];
    const next = s[i + 1];
    if (c === "=" && depth === 0 && next !== "=" && prev !== "=" && prev !== "<" && prev !== ">" && prev !== "!") {
      parts.push(cur);
      cur = "";
    } else cur += c;
  }
  parts.push(cur);
  return parts.map((p) => p.trim());
}

export function parseEquation(s: string): { lhs: MathNode; rhs: MathNode; lhsText: string; rhsText: string } {
  const parts = splitEquals(s);
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new Error(`Expected exactly one "=" in "${s}"`);
  }
  return { lhs: parse(parts[0]), rhs: parse(parts[1]), lhsText: parts[0], rhsText: parts[1] };
}
