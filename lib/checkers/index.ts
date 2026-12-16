/**
 * Local (non-LLM) checkers. Pure functions: fast, deterministic, no network.
 *
 * For each math item we:
 *  1. verify the "check" string (symbolic simplify + numeric spot check, or
 *     derivative / substitution for those types),
 *  2. confirm the LaTeX "display" says the same thing as the "check",
 *  3. run a units check for physics and chemistry.
 * Chemical equations are checked by counting atoms instead (see reaction.ts).
 * Graph scenes additionally confirm the plotted function equals the equation shown.
 */
import type { MathNode } from "mathjs";
import type { MathItem, Scene, StepResult, Subject } from "@/lib/schema/lesson";
import { sampleFunction } from "@/lib/curve";
import { latexParts } from "./latex";
import { freeSymbols, math, parseEquation, splitEquals } from "./mathjs";
import { numericEquivalent, symbolicDifference, type Verdict } from "./numeric";
import { checkBalance, sameReaction } from "./reaction";
import { checkUnits, DEFAULT_SYMBOL_UNITS } from "./units";

export interface CheckContext {
  subject: Subject;
  units?: Record<string, string>;
}

interface Core {
  verdict: Verdict;
  details: string[];
  errors: string[];
  /** The statement the display must match: an expression value or an equation. */
  target?:
    | { kind: "value"; expr: string; f?: { variable: string; expr: string } }
    | { kind: "equation"; lhs: string; rhs: string };
  symbols: Set<string>;
}

function identity(lhs: string, rhs: string, what: string): Core {
  const sym = symbolicDifference(lhs, rhs);
  const num = numericEquivalent(lhs, rhs);
  const details = [`symbolic: ${sym.detail}`, `numeric: ${num.detail}`];
  const symbols = new Set([...freeSymbols(math.parse(lhs)), ...freeSymbols(math.parse(rhs))]);
  if (num.verdict === "fail" || sym.verdict === "fail") {
    return {
      verdict: "fail",
      details,
      errors: [`${what} is false: ${num.verdict === "fail" ? num.detail : sym.detail}`],
      symbols,
    };
  }
  if (num.verdict === "pass") return { verdict: "pass", details, errors: [], symbols };
  return {
    verdict: "inconclusive",
    details,
    errors: [`${what} could not be confirmed (${num.detail})`],
    symbols,
  };
}

function substitute(node: MathNode, name: string, value: MathNode): MathNode {
  return node.transform((n) =>
    (n as { isSymbolNode?: boolean }).isSymbolNode &&
    (n as unknown as { name: string }).name === name
      ? new math.ParenthesisNode(value)
      : n,
  );
}

function isSymbol(node: MathNode): string | null {
  return (node as { isSymbolNode?: boolean }).isSymbolNode
    ? (node as unknown as { name: string }).name
    : null;
}

/** Every type except "reaction", which has its own check below. */
function coreCheck(item: MathItem & { type: Exclude<MathItem["type"], "reaction"> }): Core {
  const check = item.check.trim();
  switch (item.type) {
    case "equality":
    case "simplify": {
      const { lhsText, rhsText } = parseEquation(check);
      const r = identity(lhsText, rhsText, `"${check}"`);
      return { ...r, target: { kind: "value", expr: rhsText } };
    }
    case "derivative": {
      const parts = splitEquals(check);
      if (parts.length !== 2) throw new Error(`derivative check must look like "d/dx (f) = g"`);
      const m = parts[0].match(/^d\s*\/\s*d([A-Za-z]\w*)\s*\(([\s\S]*)\)$/);
      if (!m) throw new Error(`derivative check must look like "d/dx (f) = g", got "${parts[0]}"`);
      const [, v, f] = m;
      const d = math.derivative(f, v).toString();
      const r = identity(d, parts[1], `derivative of ${f}`);
      r.details.unshift(`computed d/d${v}: ${d}`);
      r.symbols.add(v);
      for (const s of freeSymbols(math.parse(f))) r.symbols.add(s);
      return { ...r, target: { kind: "value", expr: parts[1], f: { variable: v, expr: f } } };
    }
    case "solve": {
      const eqs = check
        .split(";")
        .map((s) => s.trim())
        .filter(Boolean);
      if (eqs.length < 2) throw new Error(`solve check must look like "equation ; x = value"`);
      const base = parseEquation(eqs[0]);
      const details: string[] = [];
      const errors: string[] = [];
      const symbols = new Set([...freeSymbols(base.lhs), ...freeSymbols(base.rhs)]);
      let verdict: Verdict = "pass";
      for (const e of eqs.slice(1)) {
        const sol = parseEquation(e);
        for (const s of [...freeSymbols(sol.lhs), ...freeSymbols(sol.rhs)]) symbols.add(s);
        const solVar = isSymbol(sol.lhs);
        const baseVar = isSymbol(base.lhs);
        let l: MathNode, r: MathNode, how: string;
        if (
          solVar &&
          symbols.has(solVar) &&
          [...freeSymbols(base.lhs), ...freeSymbols(base.rhs)].includes(solVar)
        ) {
          l = substitute(base.lhs, solVar, sol.rhs);
          r = substitute(base.rhs, solVar, sol.rhs);
          how = `substituting ${e} into ${eqs[0]}`;
        } else if (baseVar) {
          l = substitute(sol.lhs, baseVar, base.rhs);
          r = substitute(sol.rhs, baseVar, base.rhs);
          how = `substituting ${eqs[0]} into ${e}`;
        } else {
          throw new Error(`solve check needs "var = ..." on one side`);
        }
        const res = numericEquivalent(l, r);
        details.push(`${how}: ${res.detail}`);
        if (res.verdict === "fail") {
          verdict = "fail";
          errors.push(`"${e}" does not follow from "${eqs[0]}" (${res.detail})`);
        } else if (res.verdict === "inconclusive" && verdict === "pass") {
          verdict = "inconclusive";
          errors.push(`could not confirm "${e}" (${res.detail})`);
        }
      }
      const last = parseEquation(eqs[eqs.length - 1]);
      return {
        verdict,
        details,
        errors,
        symbols,
        target: { kind: "equation", lhs: last.lhsText, rhs: last.rhsText },
      };
    }
    case "relation": {
      const { lhsText, rhsText, lhs, rhs } = parseEquation(check);
      return {
        verdict: "inconclusive",
        details: ["law/definition: not provable by algebra"],
        errors: [],
        symbols: new Set([...freeSymbols(lhs), ...freeSymbols(rhs)]),
        target: { kind: "equation", lhs: lhsText, rhs: rhsText },
      };
    }
  }
}

/** Confirms the LaTeX display states the same thing as the check. */
function displayMatches(item: MathItem, core: Core): { ok: boolean; detail: string } {
  const parts = latexParts(item.display, core.symbols);
  const t = core.target;
  if (!t) return { ok: false, detail: "nothing to compare" };

  if (t.kind === "equation") {
    if (parts.length !== 2)
      return {
        ok: false,
        detail: `display should be one equation (found ${parts.length - 1} "=")`,
      };
    const [a, b] = parts;
    if (!a.expr || !b.expr)
      return { ok: false, detail: `could not read display: ${a.error ?? b.error}` };
    const straight =
      numericEquivalent(a.expr, t.lhs).verdict === "pass" &&
      numericEquivalent(b.expr, t.rhs).verdict === "pass";
    const swapped =
      !straight &&
      numericEquivalent(a.expr, t.rhs).verdict === "pass" &&
      numericEquivalent(b.expr, t.lhs).verdict === "pass";
    return straight || swapped
      ? { ok: true, detail: "display matches check" }
      : { ok: false, detail: `display "${item.display}" does not match check "${item.check}"` };
  }

  // value: every part must equal the result, except a leading label ("v", "f'(\pi)")
  // or a leading d/dx(...) which must match the differentiated function.
  let compared = 0;
  for (let k = 0; k < parts.length; k++) {
    const p = parts[k];
    if (k === 0 && p.derivativeOf) {
      if (!t.f)
        return { ok: false, detail: "display shows d/dx but the check is not a derivative" };
      if (numericEquivalent(p.derivativeOf.expr, t.f.expr).verdict !== "pass") {
        return {
          ok: false,
          detail: `display differentiates "${p.derivativeOf.expr}" but check uses "${t.f.expr}"`,
        };
      }
      continue;
    }
    if (k === 0 && parts.length > 1) {
      const sym = p.expr ? isSymbol(math.parse(p.expr)) : null;
      if (!p.expr || (sym && !core.symbols.has(sym))) continue; // a label like "v" or "f'(\pi)"
      if (t.f) {
        // first part of a derivative display that isn't d/dx(...) — e.g. "y'" — treat as label
        continue;
      }
    }
    if (!p.expr)
      return { ok: false, detail: `could not read part ${k + 1} of the display (${p.error})` };
    const r = numericEquivalent(p.expr, t.expr);
    if (r.verdict !== "pass")
      return { ok: false, detail: `display part "${p.expr}" ≠ "${t.expr}" (${r.detail})` };
    compared++;
  }
  return compared > 0
    ? { ok: true, detail: "display matches check" }
    : { ok: false, detail: "display has nothing to compare" };
}

function checkReaction(item: MathItem): StepResult {
  try {
    const balance = checkBalance(item.check);
    const details = [`balance: ${balance.detail}`];
    const errors = balance.ok ? [] : [`The equation is not balanced (${balance.detail})`];
    if (!sameReaction(item.display, item.check)) {
      errors.push(
        `Display/check mismatch: display "${item.display}" does not match check "${item.check}"`,
      );
    }
    return { status: errors.length ? "unverified" : "verified", details, errors };
  } catch (e) {
    return {
      status: "unverified",
      details: [],
      errors: [`Could not read reaction "${item.check}": ${(e as Error).message}`],
    };
  }
}

export function checkMathItem(item: MathItem, ctx: CheckContext): StepResult {
  if (item.type === "reaction") return checkReaction(item);
  let core: Core;
  try {
    core = coreCheck(item as Parameters<typeof coreCheck>[0]);
  } catch (e) {
    return {
      status: "unverified",
      details: [],
      errors: [`Could not parse check "${item.check}" (${item.type}): ${(e as Error).message}`],
    };
  }
  const details = [...core.details];
  const errors = [...core.errors];

  let disp: { ok: boolean; detail: string };
  try {
    disp = displayMatches(item, core);
  } catch (e) {
    disp = { ok: false, detail: `could not compare display: ${(e as Error).message}` };
  }
  details.push(`display: ${disp.detail}`);
  if (!disp.ok) errors.push(`Display/check mismatch: ${disp.detail}`);

  let unitsOk = false;
  // Physics letters have well-known units (v is m/s…). In chemistry the same letters mean
  // other things (n, M, V), so there we only use the units the lesson itself gives.
  const units =
    ctx.subject === "physics"
      ? { ...DEFAULT_SYMBOL_UNITS, ...ctx.units }
      : ctx.subject === "chemistry"
        ? ctx.units
        : undefined;
  if (units && core.symbols.size > 0) {
    const u = checkUnits(item.check, units);
    details.push(`units: ${u.detail}`);
    if (u.verdict === "fail") errors.push(`Units: ${u.detail}`);
    unitsOk = u.verdict === "pass";
  }

  if (errors.length) return { status: "unverified", details, errors };
  if (item.type === "relation")
    return { status: unitsOk ? "units-ok" : "reviewed", details, errors };
  return { status: core.verdict === "pass" ? "verified" : "unverified", details, errors };
}

/** Graph scenes: the plotted fn must equal the equation shown. */
export function checkGraph(scene: Extract<Scene, { template: "graph" }>): string[] {
  const errors: string[] = [];
  const { fn, xRange, label } = scene.onScreen;
  const [x0, x1] = xRange;
  if (!(x1 > x0)) return [`Graph xRange [${x0}, ${x1}] is invalid`];
  let fnNode: MathNode;
  try {
    fnNode = math.parse(fn);
  } catch (e) {
    return [`Graph fn "${fn}" is not valid math.js: ${(e as Error).message}`];
  }
  const fnVars = [...freeSymbols(fnNode)];
  if (fnVars.some((v) => v !== "x"))
    return [`Graph fn "${fn}" must use only x (found ${fnVars.join(", ")})`];

  // Plottable: finite at most sample points.
  const c = fnNode.compile();
  let finite = 0;
  for (let k = 0; k <= 40; k++) {
    try {
      const y = c.evaluate({ x: x0 + ((x1 - x0) * k) / 40 });
      if (typeof y === "number" && Number.isFinite(y)) finite++;
    } catch {
      /* ignore */
    }
  }
  if (finite < 30) errors.push(`Graph fn "${fn}" is undefined over most of x in [${x0}, ${x1}]`);

  const toX = (expr: string): MathNode | null => {
    const node = math.parse(expr);
    const vars = [...freeSymbols(node)];
    if (vars.length > 1) return null;
    return vars.length === 1 && vars[0] !== "x" ? substitute(node, vars[0], math.parse("x")) : node;
  };
  const sameAsFn = (expr: string) => {
    const n = toX(expr);
    if (!n) return false;
    return numericEquivalent(fnNode, n, { range: [x0, x1] }).verdict === "pass";
  };

  const item = scene.math[0];
  if (!item) return [...errors, "Graph scene has no math item for the plotted equation"];
  try {
    const { rhsText } = parseEquation(item.check);
    if (!sameAsFn(rhsText))
      errors.push(`Plotted fn "${fn}" does not equal the equation "${item.check}"`);
  } catch (e) {
    errors.push(`Graph equation "${item.check}" unreadable: ${(e as Error).message}`);
  }
  const labelParts = latexParts(label);
  const last = labelParts[labelParts.length - 1];
  if (!last?.expr)
    errors.push(`Graph label "${label}" could not be read (${last?.error ?? "empty"})`);
  else if (!sameAsFn(last.expr))
    errors.push(`Graph label "${label}" does not match the plotted fn "${fn}"`);
  return errors;
}

/** The graph's points, worked out here so the browser doesn't need to download math.js (over 1 MB). */
export const sampleCurve = (fn: string, xRange: [number, number]) =>
  sampleFunction(math.compile, fn, xRange);

export interface LocalSceneCheck {
  steps: StepResult[];
  errors: string[];
}

export function checkSceneLocal(scene: Scene, ctx: CheckContext): LocalSceneCheck {
  const steps = scene.math.map((m) => checkMathItem(m, ctx));
  const errors: string[] = [];
  steps.forEach((s, i) => s.errors.forEach((e) => errors.push(`Math step ${i + 1}: ${e}`)));
  if (scene.template === "graph") {
    const g = checkGraph(scene);
    errors.push(...g);
    if (!g.length && steps[0] && steps[0].status !== "unverified") {
      steps[0] = {
        ...steps[0],
        status: "verified",
        details: [...steps[0].details, "graph: plot matches the equation shown"],
      };
    } else if (g.length && steps[0]) {
      steps[0] = { ...steps[0], status: "unverified", errors: [...steps[0].errors, ...g] };
    }
  }
  return { steps, errors };
}
