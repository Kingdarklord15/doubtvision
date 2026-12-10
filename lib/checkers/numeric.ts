/**
 * Numeric spot checks and symbolic simplification.
 *
 * numericEquivalent: substitutes random values into both expressions; they
 * must agree at 3 independent points within tolerance.
 * symbolicDifference: math.js simplify(a - b) — "pass" if it reduces to 0,
 * "fail" if it reduces to a non-zero constant, otherwise "inconclusive"
 * (common for trig identities; the numeric check then decides).
 */
import type { MathNode } from "mathjs";
import { assertTime } from "./deadline";
import { freeSymbols, math, memoString, parse } from "./mathjs";

export type Verdict = "pass" | "fail" | "inconclusive";

const REQUIRED_POINTS = 3;
const MAX_TRIES = 40;

function close(a: number, b: number) {
  return Math.abs(a - b) <= 1e-7 * Math.max(1, Math.abs(a), Math.abs(b));
}

function asReal(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  return null;
}

/** Deterministic PRNG so failures are reproducible in tests and logs. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

export interface NumericResult {
  verdict: Verdict;
  detail: string;
}

type NumericOpts = { range?: [number, number]; seed?: number; fixed?: Record<string, number> };
const numericMemo = new Map<string, NumericResult>();

export function numericEquivalent(a: MathNode | string, b: MathNode | string, opts: NumericOpts = {}): NumericResult {
  // String inputs are memoised (the result is deterministic: seeded PRNG).
  if (typeof a === "string" && typeof b === "string") {
    const key = `${a}\u0000${b}\u0000${JSON.stringify(opts)}`;
    const hit = numericMemo.get(key);
    if (hit) return hit;
    const r = numericEquivalentUncached(a, b, opts);
    if (numericMemo.size >= 4000) numericMemo.delete(numericMemo.keys().next().value as string);
    numericMemo.set(key, r);
    return r;
  }
  return numericEquivalentUncached(a, b, opts);
}

function numericEquivalentUncached(a: MathNode | string, b: MathNode | string, opts: NumericOpts): NumericResult {
  assertTime();
  const na = typeof a === "string" ? parse(a) : a;
  const nb = typeof b === "string" ? parse(b) : b;
  const vars = [...new Set([...freeSymbols(na), ...freeSymbols(nb)])].filter((v) => !(opts.fixed && v in opts.fixed));
  const ca = na.compile();
  const cb = nb.compile();
  const [lo, hi] = opts.range ?? [0.3, 2.7];
  const rand = rng(opts.seed ?? 12345);

  if (vars.length === 0) {
    try {
      const va = asReal(ca.evaluate({ ...opts.fixed }));
      const vb = asReal(cb.evaluate({ ...opts.fixed }));
      if (va === null || vb === null) return { verdict: "inconclusive", detail: "value is not a real number" };
      return close(va, vb)
        ? { verdict: "pass", detail: `both sides = ${round(va)}` }
        : { verdict: "fail", detail: `left = ${round(va)}, right = ${round(vb)}` };
    } catch (e) {
      return { verdict: "inconclusive", detail: `could not evaluate: ${(e as Error).message}` };
    }
  }

  let good = 0;
  for (let t = 0; t < MAX_TRIES && good < REQUIRED_POINTS; t++) {
    assertTime();
    const scope: Record<string, number> = { ...opts.fixed };
    for (const v of vars) scope[v] = lo + (hi - lo) * rand();
    let va: number | null;
    let vb: number | null;
    try {
      va = asReal(ca.evaluate(scope));
      vb = asReal(cb.evaluate(scope));
    } catch {
      continue;
    }
    if (va === null || vb === null) continue;
    if (!close(va, vb)) {
      const at = vars.map((v) => `${v}=${round(scope[v])}`).join(", ");
      return { verdict: "fail", detail: `differs at ${at}: ${round(va)} vs ${round(vb)}` };
    }
    good++;
  }
  return good >= REQUIRED_POINTS
    ? { verdict: "pass", detail: `${REQUIRED_POINTS} random points match` }
    : { verdict: "inconclusive", detail: "could not find enough valid points to test" };
}

const simplifyMemo = memoString((s) => math.simplify(s));

export function symbolicDifference(a: string, b: string): NumericResult {
  assertTime();
  try {
    const diff = simplifyMemo(`(${a}) - (${b})`);
    const str = diff.toString();
    if (str === "0") return { verdict: "pass", detail: "simplifies to 0" };
    if ((diff as { isConstantNode?: boolean }).isConstantNode) {
      const v = Number(diff.compile().evaluate({}));
      if (Number.isFinite(v) && Math.abs(v) < 1e-9) return { verdict: "pass", detail: "simplifies to 0" };
      return { verdict: "fail", detail: `difference simplifies to ${str}` };
    }
    return { verdict: "inconclusive", detail: "symbolic simplification inconclusive" };
  } catch (e) {
    return { verdict: "inconclusive", detail: `simplify failed: ${(e as Error).message}` };
  }
}

export function round(n: number) {
  return Math.abs(n) >= 1e4 || (Math.abs(n) < 1e-3 && n !== 0) ? n.toExponential(3) : String(Math.round(n * 1e4) / 1e4);
}
