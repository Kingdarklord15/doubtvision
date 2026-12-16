/**
 * Chemistry check: is a chemical equation balanced?
 *
 * A reaction is written in plain text, e.g. "2 H2 + O2 -> 2 H2O" or
 * "Zn + Cu^2+ -> Zn^2+ + Cu". We count every atom (and the total charge) on
 * both sides. Same counts on both sides = balanced.
 */

type Counts = Record<string, number>;

export interface ReactionResult {
  ok: boolean;
  detail: string;
}

const CHARGE = "charge";
const ELEMENTS = new Set(
  (
    "H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr " +
    "Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu " +
    "Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr"
  ).split(" "),
);

/** Counts atoms in one formula such as "Ca(OH)2", "CuSO4.5H2O" or "SO4^2-". */
export function countAtoms(formula: string): Counts {
  let f = formula.replace(/\((?:s|l|g|aq)\)$/i, "").trim();
  const total: Counts = {};
  const add = (name: string, n: number) => (total[name] = (total[name] ?? 0) + n);

  // Electron: "e-" or "e^-"
  if (/^e\^?-$/.test(f)) return { [CHARGE]: -1 };

  // Charge at the end: "^2+", "^-", "^3-"
  const charge = f.match(/\^(\d*)([+-])$/);
  if (charge) {
    add(CHARGE, Number(charge[1] || 1) * (charge[2] === "+" ? 1 : -1));
    f = f.slice(0, charge.index);
  }

  // Water of crystallisation: "CuSO4.5H2O"
  for (const piece of f.split(/[.·]/)) {
    const m = piece.match(/^(\d*)(.+)$/);
    if (!m) throw new Error(`could not read "${formula}"`);
    const times = Number(m[1] || 1);
    const stack: Counts[] = [{}];
    const token = /([A-Z][a-z]?)(\d*)|([([])|([)\]])(\d*)/y;
    while (token.lastIndex < m[2].length) {
      const t = token.exec(m[2]);
      if (!t) throw new Error(`could not read "${formula}"`);
      const top = stack[stack.length - 1];
      if (t[1]) {
        if (!ELEMENTS.has(t[1])) throw new Error(`"${t[1]}" is not an element`);
        top[t[1]] = (top[t[1]] ?? 0) + Number(t[2] || 1);
      } else if (t[3]) {
        stack.push({});
      } else {
        const inner = stack.pop()!;
        const outer = stack[stack.length - 1];
        if (!outer) throw new Error(`brackets don't match in "${formula}"`);
        for (const [el, n] of Object.entries(inner))
          outer[el] = (outer[el] ?? 0) + n * Number(t[5] || 1);
      }
    }
    if (stack.length !== 1) throw new Error(`brackets don't match in "${formula}"`);
    for (const [el, n] of Object.entries(stack[0])) add(el, n * times);
  }
  return total;
}

interface Term {
  times: number;
  formula: string;
}

/** "2 H2 + O2" → [{2, H2}, {1, O2}]. A "+" that joins two substances has spaces around it. */
function readSide(side: string): Term[] {
  return side
    .trim()
    .split(/\s+\+\s+/)
    .map((raw) => {
      const m = raw.trim().match(/^(\d+(?:\/\d+|\.\d+)?)?\s*(\S+)$/);
      if (!m) throw new Error(`could not read "${raw.trim()}"`);
      const [top, bottom] = (m[1] ?? "1").split("/").map(Number);
      return { times: bottom ? top / bottom : top, formula: m[2] };
    });
}

function readReaction(text: string): [Term[], Term[]] {
  const sides = text.split(/<=>|->|→|⇌|=/);
  if (sides.length !== 2) throw new Error(`a reaction needs one arrow, like "2 H2 + O2 -> 2 H2O"`);
  return [readSide(sides[0]), readSide(sides[1])];
}

function total(terms: Term[]): Counts {
  const out: Counts = {};
  for (const t of terms)
    for (const [el, n] of Object.entries(countAtoms(t.formula)))
      out[el] = (out[el] ?? 0) + n * t.times;
  return out;
}

export function checkBalance(check: string): ReactionResult {
  const [left, right] = readReaction(check).map(total);
  const names = [...new Set([...Object.keys(left), ...Object.keys(right)])];
  const wrong = names.filter((n) => Math.abs((left[n] ?? 0) - (right[n] ?? 0)) > 1e-9);
  if (wrong.length) {
    return {
      ok: false,
      detail: wrong
        .map((n) => `${n}: ${left[n] ?? 0} on the left, ${right[n] ?? 0} on the right`)
        .join("; "),
    };
  }
  const atoms = names.filter((n) => n !== CHARGE).map((n) => `${n} ${left[n]}`);
  return {
    ok: true,
    detail: `atoms match on both sides (${atoms.join(", ")})${names.includes(CHARGE) ? " and so does the charge" : ""}`,
  };
}

/** Turns the LaTeX a student sees into the plain text form used by the check. */
export function latexToReaction(latex: string): string {
  return latex
    .replace(/\\(?:x)?(?:rightarrow|longrightarrow|to)(?:\[[^\]]*\])?(?:\{[^{}]*\})?/g, " -> ")
    .replace(/\\(?:x)?(?:rightleftharpoons|leftrightarrow)(?:\[[^\]]*\])?(?:\{[^{}]*\})?/g, " <=> ")
    .replace(/\\(?:frac|tfrac)\{(\d+)\}\{(\d+)\}/g, "$1/$2 ")
    .replace(/\\(?:mathrm|text|ce|rm)\b/g, "")
    .replace(/\\(?:uparrow|downarrow|,|;|!|:|quad|left|right)/g, " ")
    .replace(/\\cdot/g, ".")
    .replace(/\^\{?(\d*)([+-])\}?/g, (_, n, sign) => `^${n}§${sign === "+" ? "p" : "m"}`) // protect charges from the "+" spacing below
    .replace(/[{}_~$]/g, "")
    .replace(/\+/g, " + ")
    .replace(/§p/g, "+")
    .replace(/§m/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

const normal = (terms: Term[]) =>
  terms
    .map((t) => `${t.times}*${t.formula.replace(/\((?:s|l|g|aq)\)$/i, "").replace(/·/g, ".")}`)
    .sort()
    .join("+");

/** The equation shown must list the same substances and numbers as the one checked. */
export function sameReaction(displayLatex: string, check: string): boolean {
  try {
    // Join pieces the LaTeX left apart ("2 H2 (g)" → "2 H2(g)").
    const shown = readReaction(
      latexToReaction(displayLatex).replace(/\s+\((s|l|g|aq)\)/gi, "($1)"),
    );
    const real = readReaction(check);
    return normal(shown[0]) === normal(real[0]) && normal(shown[1]) === normal(real[1]);
  } catch {
    return false;
  }
}
