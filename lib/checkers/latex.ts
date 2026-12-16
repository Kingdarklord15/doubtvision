/**
 * A small, strict LaTeX → math.js converter for the subset of LaTeX our
 * prompts allow. It exists so that "✓ verified" applies to what the student
 * SEES (the LaTeX display), not just to the hidden "check" string.
 *
 * Anything outside the subset throws — the caller then treats the step as
 * unverified and asks the writer to simplify it. Better honest than clever.
 */
import { FUNCTIONS, math } from "./mathjs";

const GREEK = [
  "alpha",
  "beta",
  "gamma",
  "delta",
  "epsilon",
  "varepsilon",
  "zeta",
  "eta",
  "theta",
  "vartheta",
  "iota",
  "kappa",
  "lambda",
  "mu",
  "nu",
  "xi",
  "rho",
  "sigma",
  "tau",
  "upsilon",
  "phi",
  "varphi",
  "chi",
  "psi",
  "omega",
  "Gamma",
  "Delta",
  "Theta",
  "Lambda",
  "Xi",
  "Sigma",
  "Phi",
  "Psi",
  "Omega",
];
const GREEK_SET = new Set([...GREEK, "pi"]);

const FN_MAP: Record<string, string> = {
  sin: "sin",
  cos: "cos",
  tan: "tan",
  sec: "sec",
  csc: "csc",
  cot: "cot",
  arcsin: "asin",
  arccos: "acos",
  arctan: "atan",
  sinh: "sinh",
  cosh: "cosh",
  tanh: "tanh",
  ln: "log",
  log: "log10",
  exp: "exp",
};

type Tok = { t: "cmd"; v: string } | { t: "ch"; v: string };

function tokenize(s: string): Tok[] {
  const out: Tok[] = [];
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if (c === "\\") {
      const m = s.slice(i + 1).match(/^([A-Za-z]+|.)/);
      if (!m) throw new Error("Dangling backslash");
      out.push({ t: "cmd", v: m[1] });
      i += 1 + m[1].length;
    } else if (/\s/.test(c)) {
      out.push({ t: "ch", v: " " });
      i++;
    } else {
      out.push({ t: "ch", v: c });
      i++;
    }
  }
  return out;
}

class Converter {
  private i = 0;
  constructor(private toks: Tok[]) {}

  private peek(): Tok | undefined {
    return this.toks[this.i];
  }
  private skipSpace() {
    while (this.peek()?.t === "ch" && this.peek()!.v === " ") this.i++;
  }
  private isCh(v: string) {
    const p = this.peek();
    return p?.t === "ch" && p.v === v;
  }

  /** Reads `{...}` (converted) or a single token as a group. */
  private group(): string {
    this.skipSpace();
    if (this.isCh("{")) {
      this.i++;
      const inner = this.sequence("}");
      if (!this.isCh("}")) throw new Error("Unclosed {");
      this.i++;
      return inner;
    }
    const tok = this.peek();
    if (!tok) throw new Error("Missing argument");
    // A single token: one char, or one command (e.g. \pi)
    return this.atom();
  }

  /** Raw tokens of a bracketed optional arg `[...]`. */
  private optional(): string | null {
    this.skipSpace();
    if (!this.isCh("[")) return null;
    this.i++;
    const inner = this.sequence("]");
    if (!this.isCh("]")) throw new Error("Unclosed [");
    this.i++;
    return inner;
  }

  /** Converts tokens until the closing char (not consumed). */
  sequence(close?: string): string {
    let out = "";
    while (this.i < this.toks.length) {
      if (close && this.isCh(close)) break;
      out += this.atom();
    }
    return out;
  }

  /** Argument of a function written without parentheses: `\sin x`, `\sin 2x`, `\cos\theta`. */
  private fnArgument(): string {
    this.skipSpace();
    if (this.isCh("(")) {
      this.i++;
      const inner = this.sequence(")");
      if (!this.isCh(")")) throw new Error("Unclosed (");
      this.i++;
      return inner;
    }
    if (this.isCh("{")) return this.group();
    let out = "";
    while (this.i < this.toks.length) {
      const p = this.peek()!;
      if (p.t === "ch" && /[0-9A-Za-z.]/.test(p.v)) {
        out += p.v;
        this.i++;
        continue;
      }
      if (p.t === "ch" && p.v === "^") {
        this.i++;
        out += `^(${this.group()})`;
        continue;
      }
      if (p.t === "cmd" && GREEK_SET.has(p.v)) {
        out += ` ${p.v} `;
        this.i++;
        continue;
      }
      break;
    }
    if (!out.trim()) throw new Error("Function without argument");
    return out;
  }

  atom(): string {
    const tok = this.toks[this.i++];
    if (!tok) return "";
    if (tok.t === "ch") {
      switch (tok.v) {
        case "{": {
          const inner = this.sequence("}");
          if (!this.isCh("}")) throw new Error("Unclosed {");
          this.i++;
          return `(${inner})`;
        }
        case "^":
          return `^(${this.group()})`;
        case "_":
          throw new Error("Unsupported subscript"); // handled by pre-pass
        case "[":
          return "(";
        case "]":
          return ")";
        case "'":
          throw new Error("Prime notation is not machine-readable");
        case "−":
          return "-";
        case "×":
        case "·":
          return "*";
        case "π":
          return " pi ";
        case "θ":
          return " theta ";
        case "|":
          throw new Error("Absolute value bars are not supported");
        default:
          if (/[0-9A-Za-z.+\-*/()=, ]/.test(tok.v)) return tok.v;
          throw new Error(`Unsupported character "${tok.v}"`);
      }
    }
    const c = tok.v;
    if (c === "frac" || c === "dfrac" || c === "tfrac") {
      const a = this.group();
      const b = this.group();
      return `((${a})/(${b}))`;
    }
    if (c === "sqrt") {
      const n = this.optional();
      const a = this.group();
      return n ? `nthRoot(${a}, ${n})` : `sqrt(${a})`;
    }
    if (c in FN_MAP) {
      this.skipSpace();
      let power: string | null = null;
      if (this.isCh("^")) {
        this.i++;
        power = this.group();
      }
      const arg = this.fnArgument();
      const call = `${FN_MAP[c]}(${arg})`;
      return power ? ` (${call})^(${power}) ` : ` ${call} `;
    }
    if (GREEK_SET.has(c)) return ` ${c} `;
    if (c === "cdot" || c === "times") return "*";
    if (c === "div") return "/";
    if (c === "left" || c === "right" || c === "displaystyle" || c === "big" || c === "Big")
      return "";
    if (
      c === "," ||
      c === ";" ||
      c === "!" ||
      c === ":" ||
      c === " " ||
      c === "quad" ||
      c === "qquad"
    )
      return " ";
    if (c === "{") return "(";
    if (c === "}") return ")";
    throw new Error(`Unsupported LaTeX command \\${c}`);
  }
}

/** Splits unknown multi-letter identifiers ("at" → "a t") and adds explicit "*". */
function finalize(expr: string, known: Set<string>): string {
  const tokens = expr.match(/\d+\.?\d*|\.\d+|[A-Za-z][A-Za-z0-9]*|\S/g) ?? [];
  const expanded: string[] = [];
  for (const tk of tokens) {
    if (/^[A-Za-z]/.test(tk)) {
      if (
        FUNCTIONS.has(tk) ||
        GREEK_SET.has(tk) ||
        known.has(tk) ||
        tk.length === 1 ||
        /^[A-Za-z][0-9]+$/.test(tk)
      ) {
        expanded.push(tk);
      } else {
        // e.g. "at" → a, t   (but keep "v0"-style names handled above)
        const m = tk.match(/[A-Za-z][0-9]*/g) ?? [];
        expanded.push(...m);
      }
    } else expanded.push(tk);
  }
  const isValue = (t: string) => /^[A-Za-z0-9.]/.test(t) || t === ")";
  const out: string[] = [];
  for (let k = 0; k < expanded.length; k++) {
    const t = expanded[k];
    const prev = out[out.length - 1];
    if (prev !== undefined) {
      const prevIsFn = FUNCTIONS.has(prev);
      const startsValue = /^[A-Za-z0-9.]/.test(t) || t === "(";
      if (isValue(prev) && startsValue && !(prevIsFn && t === "(")) out.push("*");
    }
    out.push(t);
  }
  return out.join(" ");
}

export interface LatexPart {
  /** math.js expression, or null when the part could not be read. */
  expr: string | null;
  error?: string;
  /** For "\frac{d}{dx}(...)" parts: the variable and the inner function. */
  derivativeOf?: { variable: string; expr: string };
}

/** Converts one side of an equation. */
export function latexToMath(latex: string, known: Set<string> = new Set()): string {
  let s = latex
    .replace(/\\(text|mbox|textrm|mathrm)\s*\{[^{}]*\}/g, " ")
    .replace(/\\operatorname\s*\{([^{}]*)\}/g, "\\$1")
    .replace(/²/g, "^{2}")
    .replace(/³/g, "^{3}");
  // Subscripts: v_0 → v0, v_{max} → vmax, x_{1} → x1
  s = s
    .replace(/([A-Za-z])_\{([A-Za-z0-9]+)\}/g, "$1$2")
    .replace(/([A-Za-z])_([A-Za-z0-9])/g, "$1$2");
  const conv = new Converter(tokenize(s));
  const raw = conv.sequence();
  const result = finalize(raw, known);
  if (!result.trim()) throw new Error("Empty expression");
  math.parse(result); // throws on invalid syntax
  return result;
}

/** Splits a display equation at "=" and converts each part. */
export function latexParts(display: string, known: Set<string> = new Set()): LatexPart[] {
  const parts: string[] = [];
  let depth = 0;
  let cur = "";
  for (const c of display) {
    if (c === "{") depth++;
    if (c === "}") depth--;
    if (c === "=" && depth === 0) {
      parts.push(cur);
      cur = "";
    } else cur += c;
  }
  parts.push(cur);

  return parts.map((p) => {
    const trimmed = p.trim();
    const d = trimmed.match(/^\\frac\s*\{\s*d\s*\}\s*\{\s*d\s*([a-z])\s*\}\s*([\s\S]*)$/);
    if (d) {
      try {
        return { expr: null, derivativeOf: { variable: d[1], expr: latexToMath(d[2], known) } };
      } catch (e) {
        return { expr: null, error: (e as Error).message };
      }
    }
    try {
      return { expr: latexToMath(trimmed, known) };
    } catch (e) {
      return { expr: null, error: (e as Error).message };
    }
  });
}
