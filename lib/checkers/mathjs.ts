/** Shared math.js instance and helpers for the checkers. */
import { all, create, type MathNode } from "mathjs";

export const math = create(all, {});

export const CONSTANTS = new Set(["pi", "e", "E", "PI", "tau", "phi", "i", "Infinity", "NaN"]);
export const FUNCTIONS = new Set([
  "sin",
  "cos",
  "tan",
  "sec",
  "csc",
  "cot",
  "asin",
  "acos",
  "atan",
  "sinh",
  "cosh",
  "tanh",
  "log",
  "log10",
  "log2",
  "exp",
  "sqrt",
  "nthRoot",
  "abs",
  "cbrt",
]);

/** Free variables of an expression (excludes function names and constants). */
export function freeSymbols(node: MathNode): Set<string> {
  const out = new Set<string>();
  node.traverse((n, path, parent) => {
    if ((n as { isSymbolNode?: boolean }).isSymbolNode) {
      const name = (n as unknown as { name: string }).name;
      const isFnName =
        parent && (parent as { isFunctionNode?: boolean }).isFunctionNode && path === "fn";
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
    if (
      c === "=" &&
      depth === 0 &&
      next !== "=" &&
      prev !== "=" &&
      prev !== "<" &&
      prev !== ">" &&
      prev !== "!"
    ) {
      parts.push(cur);
      cur = "";
    } else cur += c;
  }
  parts.push(cur);
  return parts.map((p) => p.trim());
}

export function parseEquation(s: string): {
  lhs: MathNode;
  rhs: MathNode;
  lhsText: string;
  rhsText: string;
} {
  const parts = splitEquals(s);
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new Error(`Expected exactly one "=" in "${s}"`);
  }
  return {
    lhs: math.parse(parts[0]),
    rhs: math.parse(parts[1]),
    lhsText: parts[0],
    rhsText: parts[1],
  };
}
