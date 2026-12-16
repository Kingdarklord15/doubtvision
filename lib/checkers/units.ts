/**
 * Units (dimensional analysis) check for physics and chemistry.
 *
 * Every symbol gets a dimension vector [M, L, T, I, Θ, N] (mass, length, time,
 * current, temperature, amount in mol) from the lesson's "units" map. Both
 * sides of each equation must have the same dimensions. Plain numbers are treated as "any" (they may carry hidden
 * units, e.g. 5 m/s), so purely numeric lines are not units-checked.
 */
import type { MathNode } from "mathjs";
import { math, parseEquation, splitEquals } from "./mathjs";

type Dim = number[] | "any";
const DIMLESS = [0, 0, 0, 0, 0, 0];

const BASE: Record<string, number[]> = {
  m: [0, 1, 0, 0, 0, 0],
  cm: [0, 1, 0, 0, 0, 0],
  mm: [0, 1, 0, 0, 0, 0],
  km: [0, 1, 0, 0, 0, 0],
  s: [0, 0, 1, 0, 0, 0],
  min: [0, 0, 1, 0, 0, 0],
  h: [0, 0, 1, 0, 0, 0],
  hr: [0, 0, 1, 0, 0, 0],
  kg: [1, 0, 0, 0, 0, 0],
  g: [1, 0, 0, 0, 0, 0],
  N: [1, 1, -2, 0, 0, 0],
  J: [1, 2, -2, 0, 0, 0],
  W: [1, 2, -3, 0, 0, 0],
  Pa: [1, -1, -2, 0, 0, 0],
  Hz: [0, 0, -1, 0, 0, 0],
  A: [0, 0, 0, 1, 0, 0],
  C: [0, 0, 1, 1, 0, 0],
  V: [1, 2, -3, -1, 0, 0],
  ohm: [1, 2, -3, -2, 0, 0],
  K: [0, 0, 0, 0, 1, 0],
  rad: DIMLESS,
  mol: [0, 0, 0, 0, 0, 1],
  L: [0, 3, 0, 0, 0, 0],
  mL: [0, 3, 0, 0, 0, 0],
  atm: [1, -1, -2, 0, 0, 0],
  bar: [1, -1, -2, 0, 0, 0],
  M: [0, -3, 0, 0, 0, 1],
  eV: [1, 2, -2, 0, 0, 0],
  T: [1, 0, -2, -1, 0, 0],
  F: [-1, -2, 4, 2, 0, 0],
  Wb: [1, 2, -2, -1, 0, 0],
};

/** Default units for common physics symbols (used in physics lessons that don't say). */
export const DEFAULT_SYMBOL_UNITS: Record<string, string> = {
  s: "m",
  x: "m",
  d: "m",
  h: "m",
  r: "m",
  l: "m",
  L: "m",
  y: "m",
  u: "m/s",
  v: "m/s",
  v0: "m/s",
  a: "m/s^2",
  g: "m/s^2",
  t: "s",
  T: "s",
  m: "kg",
  M: "kg",
  F: "N",
  p: "kg*m/s",
  E: "J",
  K: "J",
  U: "J",
  k: "N/m",
  omega: "1/s",
  f: "Hz",
  theta: "1",
  rho: "kg/m^3",
  q: "C",
  Q: "C",
  I: "A",
};

class UnitsError extends Error {}

function eq(a: Dim, b: Dim) {
  if (a === "any" || b === "any") return true;
  return a.every((x, i) => Math.abs(x - b[i]) < 1e-9);
}

const DIM_NAMES = ["kg", "m", "s", "A", "K", "mol"];
export function dimToString(d: Dim): string {
  if (d === "any") return "(number)";
  const parts = d
    .map((p, i) => (p === 0 ? "" : p === 1 ? DIM_NAMES[i] : `${DIM_NAMES[i]}^${p}`))
    .filter(Boolean);
  return parts.length ? parts.join("·") : "dimensionless";
}

function dimsOf(node: MathNode, sym: (name: string) => Dim, numbersDimless = false): Dim {
  const n = node as MathNode & Record<string, unknown>;
  if (n.isConstantNode) return numbersDimless ? DIMLESS : "any";
  if (n.isParenthesisNode) return dimsOf(n.content as MathNode, sym, numbersDimless);
  if (n.isSymbolNode) {
    const name = n.name as string;
    if (name === "pi" || name === "e") return DIMLESS;
    return sym(name);
  }
  if (n.isOperatorNode) {
    const args = n.args as MathNode[];
    const op = n.op as string;
    if (args.length === 1) return dimsOf(args[0], sym, numbersDimless);
    const [a, b] = args.map((x) => dimsOf(x, sym, numbersDimless));
    switch (op) {
      case "+":
      case "-":
        if (!eq(a, b))
          throw new UnitsError(
            `units mismatch: cannot add or subtract ${dimToString(a)} and ${dimToString(b)}`,
          );
        return a === "any" ? b : a;
      case "*":
        if (a === "any" || b === "any") return "any";
        return a.map((x, i) => x + b[i]);
      case "/":
        if (a === "any" || b === "any") return "any";
        return a.map((x, i) => x - b[i]);
      case "^": {
        let p: number;
        try {
          p = Number(args[1].compile().evaluate({}));
        } catch {
          if (a !== "any" && !eq(a, DIMLESS))
            throw new UnitsError(`power of a quantity with units must be a number`);
          return a;
        }
        return a === "any" ? "any" : a.map((x) => x * p);
      }
    }
    throw new UnitsError(`operator ${op} not supported in units check`);
  }
  if (n.isFunctionNode) {
    const fname = ((n.fn as { name?: string }).name ?? "") as string;
    const args = (n.args as MathNode[]).map((x) => dimsOf(x, sym, numbersDimless));
    if (fname === "sqrt") return args[0] === "any" ? "any" : args[0].map((x) => x / 2);
    if (fname === "abs") return args[0];
    for (const a of args) {
      if (!eq(a, DIMLESS))
        throw new UnitsError(`${fname}() needs a dimensionless argument, got ${dimToString(a)}`);
    }
    return DIMLESS;
  }
  throw new UnitsError("expression not supported in units check");
}

/** Parses a unit string like "m/s^2", "kg*m/s", "N/m", "1". */
export function parseUnit(unit: string): number[] {
  const u = unit
    .trim()
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/·/g, "*")
    .replace(/Ω/g, "ohm");
  if (u === "" || u === "1" || u === "-") return DIMLESS;
  const d = dimsOf(
    math.parse(u),
    (name) => {
      if (!(name in BASE)) throw new UnitsError(`__unknown__${name}`);
      return BASE[name];
    },
    true,
  );
  return d === "any" ? DIMLESS : d;
}

export interface UnitsResult {
  verdict: "pass" | "fail" | "skipped";
  detail: string;
}

/** Checks every equation in a check string ("a = b", "eq ; eq"). */
export function checkUnits(check: string, units: Record<string, string> = {}): UnitsResult {
  const sym = (name: string): Dim => {
    if (!(name in units)) throw new UnitsError(`__unknown__${name}`);
    return parseUnit(units[name]);
  };
  const equations = check
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
  const checked: string[] = [];
  for (const e of equations) {
    if (splitEquals(e).length !== 2) continue;
    let lhs: MathNode, rhs: MathNode;
    try {
      ({ lhs, rhs } = parseEquation(e));
    } catch {
      return { verdict: "skipped", detail: `could not parse "${e}" for units` };
    }
    try {
      const dl = dimsOf(lhs, sym);
      const dr = dimsOf(rhs, sym);
      if (dl === "any" && dr === "any") continue; // purely numeric line
      if (!eq(dl, dr)) {
        return {
          verdict: "fail",
          detail: `units mismatch in "${e}": left is ${dimToString(dl)}, right is ${dimToString(dr)}`,
        };
      }
      checked.push(dl === "any" ? dimToString(dr) : dimToString(dl));
    } catch (err) {
      const msg = (err as Error).message;
      if (msg.startsWith("__unknown__")) {
        return { verdict: "skipped", detail: `no known unit for "${msg.slice(11)}"` };
      }
      return { verdict: "fail", detail: `in "${e}": ${msg}` };
    }
  }
  if (!checked.length) return { verdict: "skipped", detail: "no symbols with units to check" };
  return { verdict: "pass", detail: `units match (${checked.join("; ")})` };
}
