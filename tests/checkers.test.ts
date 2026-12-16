import { describe, expect, it } from "vitest";
import { checkMathItem, checkSceneLocal, sampleCurve } from "@/lib/checkers";
import { latexToMath } from "@/lib/checkers/latex";
import { checkBalance } from "@/lib/checkers/reaction";
import { checkUnits } from "@/lib/checkers/units";
import {
  DEMO_DERIVATIVES,
  DEMO_KINEMATICS,
  DEMO_PRODUCT_RULE,
  DEMO_REACTION,
  DEMO_SAMPLE,
} from "@/lib/llm/demo-lessons";
import { LessonDraftSchema, type MathItem } from "@/lib/schema/lesson";

const math = { subject: "math" as const };

describe("latexToMath", () => {
  it.each([
    ["2x\\sin x + x^{2}\\cos x", "2 * x * sin ( x ) + x ^ ( 2 ) * cos ( x )"],
    ["\\frac{v - u}{t}", "( ( v - u ) / ( t ) )"],
    ["u + a t", "u + a * t"],
    ["u + at", "u + a * t"],
    ["2\\pi\\sin\\pi", "2 * pi * sin ( pi )"],
    ["\\sin^{2} x + \\cos^2 x", "( sin ( x ) ) ^ ( 2 ) + ( cos ( x ) ) ^ ( 2 )"],
    ["v_0 + a\\cdot t", "v0 + a * t"],
  ])("%s", (latex, expected) => {
    expect(latexToMath(latex)).toBe(expected);
  });

  it("rejects unsupported notation instead of guessing", () => {
    expect(() => latexToMath("\\lim_{h \\to 0} h")).toThrow();
    expect(() => latexToMath("f'(x)")).toThrow();
  });
});

describe("checkMathItem", () => {
  it("verifies a correct derivative", () => {
    const r = checkMathItem(
      {
        display: "\\frac{d}{dx}\\left(x^{2}\\sin x\\right) = 2x\\sin x + x^{2}\\cos x",
        check: "d/dx (x^2*sin(x)) = 2*x*sin(x) + x^2*cos(x)",
        type: "derivative",
      },
      math,
    );
    expect(r.errors).toEqual([]);
    expect(r.status).toBe("verified");
  });

  it("rejects a wrong derivative (product of derivatives)", () => {
    const r = checkMathItem(
      {
        display: "\\frac{d}{dx}(x^2\\sin x) = 2x\\cos x",
        check: "d/dx (x^2*sin(x)) = 2*x*cos(x)",
        type: "derivative",
      },
      math,
    );
    expect(r.status).toBe("unverified");
    expect(r.errors.join()).toMatch(/false/);
  });

  it("catches a display that disagrees with a correct check", () => {
    const r = checkMathItem(
      {
        display: "\\frac{d}{dx}(x^2\\sin x) = 2x\\cos x",
        check: "d/dx (x^2*sin(x)) = 2*x*sin(x) + x^2*cos(x)",
        type: "derivative",
      },
      math,
    );
    expect(r.status).toBe("unverified");
    expect(r.errors.join()).toMatch(/Display\/check mismatch/);
  });

  it("verifies trig identities numerically when simplify is inconclusive", () => {
    const r = checkMathItem(
      { display: "\\sin^2 x + \\cos^2 x = 1", check: "sin(x)^2 + cos(x)^2 = 1", type: "equality" },
      math,
    );
    expect(r.status).toBe("verified");
  });

  it("rejects a false identity", () => {
    const r = checkMathItem(
      { display: "(a+b)^{2} = a^{2} + b^{2}", check: "(a+b)^2 = a^2 + b^2", type: "equality" },
      math,
    );
    expect(r.status).toBe("unverified");
  });

  it("checks solve steps by substitution", () => {
    const ok = checkMathItem(
      { display: "x = 2", check: "2*x + 3 = 7 ; x = 2", type: "solve" },
      math,
    );
    expect(ok.status).toBe("verified");
    const bad = checkMathItem(
      { display: "x = 3", check: "2*x + 3 = 7 ; x = 3", type: "solve" },
      math,
    );
    expect(bad.status).toBe("unverified");
  });

  it("treats a leading label in a chain as a label", () => {
    const r = checkMathItem(
      { display: "v = 5 + 2 \\cdot 4 = 13", check: "5 + 2*4 = 13", type: "equality" },
      math,
    );
    expect(r.status).toBe("verified");
  });

  it("never marks an unparseable check as verified", () => {
    const r = checkMathItem(
      { display: "x = 1", check: "the value of x is one", type: "equality" } as MathItem,
      math,
    );
    expect(r.status).toBe("unverified");
  });
});

describe("units", () => {
  const units = { v: "m/s", u: "m/s", a: "m/s^2", t: "s" };
  it("passes v = u + a t", () => expect(checkUnits("v = u + a*t", units).verdict).toBe("pass"));
  it("fails v = u + a t^2", () => expect(checkUnits("v = u + a*t^2", units).verdict).toBe("fail"));
  it("fails s = u t + a t (wrong units)", () =>
    expect(checkUnits("s = u*t + a*t", { ...units, s: "m" }).verdict).toBe("fail"));
  it("physics relation gets units-ok, not verified", () => {
    const r = checkMathItem(
      { display: "v = u + a t", check: "v = u + a*t", type: "relation" },
      { subject: "physics", units },
    );
    expect(r.status).toBe("units-ok");
  });
});

describe("demo lessons (seed fixtures) pass every local check", () => {
  for (const [name, lesson] of Object.entries({
    DEMO_PRODUCT_RULE,
    DEMO_KINEMATICS,
    DEMO_DERIVATIVES,
    DEMO_REACTION,
    DEMO_SAMPLE,
  })) {
    it(name, () => {
      const draft = LessonDraftSchema.parse(lesson);
      for (const scene of draft.scenes) {
        const r = checkSceneLocal(scene, { subject: draft.subject, units: draft.units });
        expect(r.errors, `${scene.id}`).toEqual([]);
      }
    });
  }

  it("product-rule equation steps are all verified (seed doubt 2)", () => {
    const draft = LessonDraftSchema.parse(DEMO_PRODUCT_RULE);
    const steps = draft.scenes.find((s) => s.template === "equationSteps")!;
    const r = checkSceneLocal(steps, { subject: "math" });
    expect(r.steps.map((s) => s.status)).toEqual(["verified", "verified", "verified"]);
  });

  it("kinematics derivation is unit-checked (seed doubt 3)", () => {
    const draft = LessonDraftSchema.parse(DEMO_KINEMATICS);
    const steps = draft.scenes.find((s) => s.template === "equationSteps")!;
    const r = checkSceneLocal(steps, { subject: "physics", units: draft.units });
    expect(r.steps.map((s) => s.status)).toEqual(["units-ok", "verified", "verified"]);
    expect(r.steps[2].details.join()).toMatch(/units match/);
  });

  it("graph check catches a plot that doesn't match its equation", () => {
    const draft = LessonDraftSchema.parse(DEMO_DERIVATIVES);
    const g = draft.scenes.find((s) => s.template === "graph")!;
    if (g.template !== "graph") throw new Error();
    const broken = { ...g, onScreen: { ...g.onScreen, fn: "x^3" } };
    expect(checkSceneLocal(broken, { subject: "math" }).errors.join()).toMatch(/does not equal/);
  });
});

describe("chemical reactions", () => {
  const reaction = (display: string, check: string) =>
    checkMathItem({ display, check, type: "reaction" }, { subject: "chemistry" });

  it("verifies a balanced equation whose LaTeX matches", () => {
    expect(
      reaction("2\\mathrm{H_2} + \\mathrm{O_2} \\rightarrow 2\\mathrm{H_2O}", "2 H2 + O2 -> 2 H2O")
        .status,
    ).toBe("verified");
    expect(reaction("\\ce{2H2 + O2 -> 2H2O}", "2 H2 + O2 -> 2 H2O").status).toBe("verified");
    expect(
      reaction(
        "\\mathrm{CaCO_3(s)} \\rightarrow \\mathrm{CaO(s)} + \\mathrm{CO_2(g)}",
        "CaCO3 -> CaO + CO2",
      ).status,
    ).toBe("verified");
  });
  it("handles brackets, water of crystallisation, fractions and charges", () => {
    expect(checkBalance("3 Ca(OH)2 + 2 H3PO4 -> Ca3(PO4)2 + 6 H2O").ok).toBe(true);
    expect(checkBalance("CuSO4.5H2O -> CuSO4 + 5 H2O").ok).toBe(true);
    expect(checkBalance("H2 + 1/2 O2 -> H2O").ok).toBe(true);
    expect(checkBalance("Zn + Cu^2+ -> Zn^2+ + Cu").ok).toBe(true);
    expect(checkBalance("MnO4^- + 5 Fe^2+ + 8 H^+ -> Mn^2+ + 5 Fe^3+ + 4 H2O").ok).toBe(true);
    expect(checkBalance("N2 + 3 H2 <=> 2 NH3").ok).toBe(true);
    expect(
      reaction(
        "\\mathrm{Zn} + \\mathrm{Cu^{2+}} \\rightarrow \\mathrm{Zn^{2+}} + \\mathrm{Cu}",
        "Zn + Cu^2+ -> Zn^2+ + Cu",
      ).status,
    ).toBe("verified");
  });
  it("rejects unbalanced atoms, unbalanced charge and unknown elements", () => {
    expect(
      reaction(
        "\\mathrm{H_2} + \\mathrm{O_2} \\rightarrow \\mathrm{H_2O}",
        "H2 + O2 -> H2O",
      ).errors.join(),
    ).toMatch(/not balanced.*O: 2 on the left, 1 on the right/);
    expect(checkBalance("Fe^2+ -> Fe^3+").ok).toBe(false);
    expect(reaction("\\mathrm{Xy_2}", "Xy2 -> Xy2").errors.join()).toMatch(/not an element/);
  });
  it("catches a display that shows a different reaction from the one checked", () => {
    expect(
      reaction("\\mathrm{H_2} + \\mathrm{O_2} \\rightarrow \\mathrm{H_2O}", "2 H2 + O2 -> 2 H2O")
        .status,
    ).toBe("unverified");
  });
});

describe("chemistry formulas", () => {
  const units = { n: "mol", m: "g", M: "g/mol" };
  it("uses the lesson's own units, not the physics ones", () => {
    const ok = checkMathItem(
      { display: "n = \\frac{m}{M}", check: "n = m/M", type: "relation" },
      { subject: "chemistry", units },
    );
    expect(ok.status).toBe("units-ok");
    const bad = checkMathItem(
      { display: "n = m M", check: "n = m*M", type: "relation" },
      { subject: "chemistry", units },
    );
    expect(bad.errors.join()).toMatch(/units mismatch/i);
  });
  it("does not fail a formula just because a unit is unfamiliar", () => {
    const r = checkMathItem(
      { display: "a = b", check: "a = b", type: "relation" },
      { subject: "physics", units: { a: "furlong", b: "m" } },
    );
    expect(r.status).toBe("reviewed");
  });
});

describe("graph samples", () => {
  it("gives evenly spaced values and marks undefined points", () => {
    const c = sampleCurve("1/x", [-1, 1]);
    expect(c).toHaveLength(241);
    expect(c[0]).toBe(-1);
    expect(c[120]).toBeNull();
    expect(sampleCurve("not valid (", [0, 1]).every((y) => y === null)).toBe(true);
  });
});
