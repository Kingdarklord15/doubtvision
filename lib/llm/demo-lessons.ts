/**
 * Hand-written lessons used ONLY in demo mode (no LLM key configured).
 * They go through exactly the same validation and checkers as LLM output,
 * so they double as end-to-end fixtures for the seed doubts in the README.
 */

export const DEMO_PRODUCT_RULE = {
  title: "Derivative of x² sin x",
  level: "class12",
  subject: "math",
  assumedMeaning: "Explaining the derivative of x² sin x using the product rule",
  scenes: [
    {
      id: "s1",
      template: "title",
      narration:
        "Explaining the derivative of x squared times sine x. It is a product of two functions. So we need one special rule.",
      onScreen: { heading: "Derivative of $x^2 \\sin x$", subheading: "The product rule" },
      math: [],
      durationHintSec: 8,
    },
    {
      id: "s2",
      template: "concept",
      narration:
        "Picture a rectangle with sides u and v. If both sides grow, the area grows in two ways. Extra width times the height. Plus the width times extra height. That is the whole product rule.",
      onScreen: {
        heading: "Two things change at once",
        keywords: ["Product of two functions", "Both parts change", "Two contributions add up"],
        analogy: "A rectangle whose width and height both grow",
      },
      math: [],
      durationHintSec: 13,
    },
    {
      id: "s3",
      template: "concept",
      narration:
        "The rule: the derivative of u times v is u-dash v, plus u v-dash. Here u is x squared. And v is sine x.",
      onScreen: {
        heading: "Product rule",
        formula: "\\frac{d}{dx}(uv) = u'v + uv'",
        keywords: ["$u = x^2$", "$v = \\sin x$"],
      },
      math: [],
      durationHintSec: 10,
    },
    {
      id: "s4",
      template: "equationSteps",
      narration:
        "First, the derivative of x squared is two x. Next, the derivative of sine x is cos x. Now plug into the rule. Two x sine x, plus x squared cos x.",
      onScreen: { heading: "Step by step", stepNotes: ["u'", "v'", "u'v + uv'"] },
      math: [
        {
          display: "\\frac{d}{dx}\\left(x^{2}\\right) = 2x",
          check: "d/dx (x^2) = 2*x",
          type: "derivative",
        },
        {
          display: "\\frac{d}{dx}\\left(\\sin x\\right) = \\cos x",
          check: "d/dx (sin(x)) = cos(x)",
          type: "derivative",
        },
        {
          display: "\\frac{d}{dx}\\left(x^{2}\\sin x\\right) = 2x\\sin x + x^{2}\\cos x",
          check: "d/dx (x^2*sin(x)) = 2*x*sin(x) + x^2*cos(x)",
          type: "derivative",
        },
      ],
      durationHintSec: 16,
    },
    {
      id: "s5",
      template: "graph",
      narration:
        "Here is the curve. Where it is flat, the derivative is zero. At x equals zero, both terms vanish. So the slope there is zero.",
      onScreen: {
        heading: "See it on the graph",
        fn: "x^2*sin(x)",
        label: "y = x^{2}\\sin x",
        xRange: [-6, 6],
        yRange: [-30, 30],
        points: [{ x: 0, label: "slope 0" }],
      },
      math: [{ display: "y = x^{2}\\sin x", check: "y = x^2*sin(x)", type: "relation" }],
      durationHintSec: 12,
    },
    {
      id: "s6",
      template: "example",
      narration:
        "Let's find the slope at x equals pi. Sine pi is zero, and cos pi is minus one. So the first term vanishes. The slope is minus pi squared.",
      onScreen: {
        heading: "Slope at $x = \\pi$",
        given: ["$f(x) = x^2 \\sin x$", "$x = \\pi$"],
        find: "$f'(\\pi)$",
        answer: "$f'(\\pi) = -\\pi^2$",
      },
      math: [
        {
          display: "f'(\\pi) = 2\\pi\\sin\\pi + \\pi^{2}\\cos\\pi = -\\pi^{2}",
          check: "2*pi*sin(pi) + pi^2*cos(pi) = -pi^2",
          type: "equality",
        },
      ],
      durationHintSec: 13,
    },
    {
      id: "s7",
      template: "commonMistake",
      narration:
        "A very common mistake is to multiply the two derivatives. That gives two x cos x, which is wrong. The derivative of a product is not the product of derivatives.",
      onScreen: {
        heading: "Common mistake",
        wrong: "$\\frac{d}{dx}(x^2 \\sin x) = 2x \\cos x$",
        right: "$2x \\sin x + x^2 \\cos x$",
        why: "Derivative of a product ≠ product of derivatives",
      },
      math: [],
      durationHintSec: 11,
    },
    {
      id: "s8",
      template: "recap",
      narration:
        "Quick recap. A product needs the product rule. u-dash v plus u v-dash. For x squared sine x, that's two x sine x plus x squared cos x.",
      onScreen: {
        heading: "Recap",
        points: [
          "Product → product rule",
          "$(uv)' = u'v + uv'$",
          "$(x^2\\sin x)' = 2x\\sin x + x^2\\cos x$",
        ],
      },
      math: [],
      durationHintSec: 10,
    },
  ],
  practiceQuestion: {
    question: "Find the derivative of x³ cos x.",
    answer: "3x² cos x − x³ sin x (product rule with u = x³, v = cos x).",
  },
};

export const DEMO_KINEMATICS = {
  title: "Why is v = u + at?",
  level: "class12",
  subject: "physics",
  assumedMeaning: "Explaining where the first equation of motion, v = u + at, comes from",
  units: { v: "m/s", u: "m/s", a: "m/s^2", t: "s" },
  scenes: [
    {
      id: "s1",
      template: "title",
      narration:
        "Explaining why v equals u plus a t. It is the first equation of motion. And it comes from one simple definition.",
      onScreen: { heading: "Why is $v = u + at$?", subheading: "First equation of motion" },
      math: [],
      durationHintSec: 8,
    },
    {
      id: "s2",
      template: "diagram",
      narration:
        "A car starts with velocity u. It speeds up steadily. Every second, it gains the same amount, a. After t seconds, its velocity is v.",
      onScreen: {
        heading: "Speed rises steadily",
        elements: [
          { kind: "line", from: [5, 45], to: [95, 45], color: "muted" },
          { kind: "rect", x: 6, y: 36, w: 16, h: 8, label: "t = 0", color: "white" },
          { kind: "arrow", from: [20, 30], to: [32, 30], label: "u", color: "teal" },
          { kind: "arrow", from: [40, 22], to: [56, 22], label: "+a each second", color: "accent" },
          { kind: "rect", x: 64, y: 36, w: 20, h: 8, label: "after t s", color: "white" },
          { kind: "arrow", from: [80, 30], to: [97, 30], label: "v", color: "teal" },
        ],
        caption: "Velocity grows by a every second",
      },
      math: [],
      durationHintSec: 11,
    },
    {
      id: "s3",
      template: "equationSteps",
      narration:
        "Acceleration is change in velocity divided by time. So a equals v minus u, over t. Multiply both sides by t. Then add u to both sides. That gives v equals u plus a t.",
      onScreen: {
        heading: "From definition to formula",
        stepNotes: [
          "Definition of acceleration",
          "Multiply both sides by t",
          "Add u to both sides",
        ],
      },
      math: [
        { display: "a = \\frac{v - u}{t}", check: "a = (v - u)/t", type: "relation" },
        { display: "a t = v - u", check: "a = (v - u)/t ; a*t = v - u", type: "solve" },
        { display: "v = u + a t", check: "a = (v - u)/t ; v = u + a*t", type: "solve" },
      ],
      durationHintSec: 15,
    },
    {
      id: "s4",
      template: "concept",
      narration:
        "Always check units. Velocity is metres per second. Acceleration times time is metres per second squared, times seconds. That's also metres per second. Both sides match.",
      onScreen: {
        heading: "Units check",
        keywords: ["$v$ → m/s", "$a\\,t$ → m/s² × s = m/s", "Both sides: m/s"],
      },
      math: [{ display: "v = u + a t", check: "v = u + a*t", type: "relation" }],
      durationHintSec: 13,
    },
    {
      id: "s5",
      template: "graph",
      narration:
        "On a velocity time graph, steady acceleration is a straight line. It starts at u, here five metres per second. Its slope is a, here two. After four seconds, v is thirteen.",
      onScreen: {
        heading: "Velocity–time graph",
        fn: "5 + 2*x",
        label: "v = 5 + 2t",
        xRange: [0, 6],
        yRange: [0, 18],
        points: [
          { x: 0, label: "u = 5" },
          { x: 4, label: "v = 13" },
        ],
      },
      math: [{ display: "v = 5 + 2t", check: "v = 5 + 2*t", type: "relation" }],
      durationHintSec: 14,
    },
    {
      id: "s6",
      template: "example",
      narration:
        "Try one. u is five, a is two, t is four. v equals five plus two times four. That's thirteen metres per second.",
      onScreen: {
        heading: "Worked example",
        given: ["$u = 5$ m/s", "$a = 2$ m/s²", "$t = 4$ s"],
        find: "$v$",
        answer: "$v = 13$ m/s",
      },
      math: [{ display: "v = 5 + 2 \\cdot 4 = 13", check: "5 + 2*4 = 13", type: "equality" }],
      durationHintSec: 10,
    },
    {
      id: "s7",
      template: "commonMistake",
      narration:
        "Careful. This formula only works when acceleration stays constant. If acceleration changes, you can't use it directly.",
      onScreen: {
        heading: "Common mistake",
        wrong: "Using $v = u + at$ when $a$ keeps changing",
        right: "Use it only for uniform acceleration",
        why: "It assumes one fixed value of a",
      },
      math: [],
      durationHintSec: 9,
    },
    {
      id: "s8",
      template: "recap",
      narration:
        "Recap. Acceleration is change in velocity over time. Rearrange it to get v equals u plus a t. Units match. And it needs constant acceleration.",
      onScreen: {
        heading: "Recap",
        points: [
          "$a = \\frac{v-u}{t}$",
          "Rearrange → $v = u + at$",
          "Units: m/s on both sides",
          "Uniform acceleration only",
        ],
      },
      math: [],
      durationHintSec: 10,
    },
  ],
  practiceQuestion: {
    question:
      "A bike starts from rest and accelerates at 3 m/s² for 6 s. What is its final velocity?",
    answer: "v = u + at = 0 + 3 × 6 = 18 m/s.",
  },
};

export const DEMO_DERIVATIVES = {
  title: "What is a derivative?",
  level: "class12",
  subject: "math",
  assumedMeaning: "Explaining derivatives in calculus",
  scenes: [
    {
      id: "s1",
      template: "title",
      narration:
        "Explaining derivatives in calculus. A derivative tells you how fast something is changing.",
      onScreen: { heading: "What is a derivative?", subheading: "Derivatives in calculus" },
      math: [],
      durationHintSec: 7,
    },
    {
      id: "s2",
      template: "concept",
      narration:
        "Think of a car's speedometer. Distance keeps changing. The speedometer shows how fast it changes right now. That instant rate is a derivative.",
      onScreen: {
        heading: "Rate of change",
        keywords: ["How fast, right now", "Speed = rate of change of distance"],
        analogy: "The speedometer reading at one instant",
      },
      math: [],
      durationHintSec: 11,
    },
    {
      id: "s3",
      template: "graph",
      narration:
        "On a graph, the rate of change is the slope. Here is y equals x squared. At x equals one, the curve rises with slope two.",
      onScreen: {
        heading: "Slope of the curve",
        fn: "x^2",
        label: "y = x^{2}",
        xRange: [-3, 3],
        yRange: [-1, 9],
        points: [{ x: 1, label: "slope 2" }],
      },
      math: [{ display: "y = x^{2}", check: "y = x^2", type: "relation" }],
      durationHintSec: 11,
    },
    {
      id: "s4",
      template: "concept",
      narration:
        "Formally, take a tiny step h. Find the slope of the short chord. Then let h shrink to zero. That limit is the derivative.",
      onScreen: {
        heading: "Definition",
        formula: "f'(x) = \\lim_{h \\to 0} \\frac{f(x+h) - f(x)}{h}",
        keywords: ["Tiny step h", "Slope of a very short chord"],
      },
      math: [],
      durationHintSec: 11,
    },
    {
      id: "s5",
      template: "equationSteps",
      narration:
        "Try f of x equals x squared. Expand, cancel, and divide by h. You get two x plus h. Now let h go to zero. The derivative is two x.",
      onScreen: {
        heading: "Worked example: $f(x) = x^2$",
        stepNotes: ["Expand and cancel", "Let h → 0"],
      },
      math: [
        {
          display: "\\frac{(x+h)^{2} - x^{2}}{h} = 2x + h",
          check: "((x+h)^2 - x^2)/h = 2*x + h",
          type: "simplify",
        },
        {
          display: "\\frac{d}{dx}\\left(x^{2}\\right) = 2x",
          check: "d/dx (x^2) = 2*x",
          type: "derivative",
        },
      ],
      durationHintSec: 15,
    },
    {
      id: "s6",
      template: "commonMistake",
      narration:
        "A common mix-up: the derivative is not the height of the curve. At x equals one, the height is one, but the slope is two.",
      onScreen: {
        heading: "Common mistake",
        wrong: "$f'(1) = f(1) = 1$",
        right: "$f'(1) = 2$",
        why: "Derivative = slope, not the y-value",
      },
      math: [],
      durationHintSec: 9,
    },
    {
      id: "s7",
      template: "recap",
      narration:
        "Recap. A derivative is a rate of change. On a graph, it's the slope. And for x squared, it is two x.",
      onScreen: {
        heading: "Recap",
        points: [
          "Derivative = rate of change",
          "Graph: slope at a point",
          "$\\frac{d}{dx}(x^2) = 2x$",
        ],
      },
      math: [],
      durationHintSec: 8,
    },
  ],
  practiceQuestion: {
    question: "Using the definition, find the derivative of f(x) = 3x.",
    answer: "(3(x+h) − 3x)/h = 3, so f'(x) = 3.",
  },
};

export const DEMO_REACTION = {
  title: "Balancing H₂ + O₂ → H₂O",
  level: "class10",
  subject: "chemistry",
  assumedMeaning: "Explaining how to balance the reaction that makes water",
  scenes: [
    {
      id: "s1",
      template: "title",
      narration:
        "Let's balance the reaction that makes water. Hydrogen and oxygen go in. Water comes out.",
      onScreen: {
        heading: "Balancing $\\mathrm{H_2} + \\mathrm{O_2} \\rightarrow \\mathrm{H_2O}$",
        subheading: "Count the atoms",
      },
      math: [],
      durationHintSec: 7,
    },
    {
      id: "s2",
      template: "concept",
      narration:
        "Atoms are never made or destroyed in a reaction. They only change partners. So each side must have the same atoms.",
      onScreen: {
        heading: "Atoms only change partners",
        keywords: ["No atom is lost", "No atom is created", "Same count on both sides"],
        analogy: "Same building blocks, new model",
      },
      math: [],
      durationHintSec: 9,
    },
    {
      id: "s3",
      template: "diagram",
      narration:
        "Take two hydrogen molecules. Add one oxygen molecule. They rearrange. Out come two water molecules, with nothing left over.",
      onScreen: {
        heading: "Two plus one makes two",
        caption: "4 H atoms and 2 O atoms on each side",
        elements: [
          { kind: "circle", x: 14, y: 16, r: 6, label: "H₂", color: "teal", filled: true },
          { kind: "circle", x: 14, y: 38, r: 6, label: "H₂", color: "teal", filled: true },
          { kind: "circle", x: 34, y: 27, r: 7, label: "O₂", color: "rose", filled: true },
          { kind: "arrow", from: [46, 27], to: [62, 27], label: "react" },
          { kind: "circle", x: 80, y: 14, r: 8, label: "H₂O", color: "accent", filled: true },
          { kind: "circle", x: 80, y: 40, r: 8, label: "H₂O", color: "accent", filled: true },
        ],
      },
      math: [],
      durationHintSec: 10,
    },
    {
      id: "s4",
      template: "equationSteps",
      narration:
        "Two waters need four hydrogen atoms. That is two H two. Two waters also need two oxygen atoms. That is one O two. Now both sides match.",
      onScreen: { heading: "Step by step", stepNotes: ["H atoms", "O atoms", "balanced"] },
      math: [
        { display: "2 \\cdot 2 = 4", check: "2*2 = 4", type: "equality" },
        { display: "1 \\cdot 2 = 2", check: "1*2 = 2", type: "equality" },
        {
          display: "2\\mathrm{H_2} + \\mathrm{O_2} \\rightarrow 2\\mathrm{H_2O}",
          check: "2 H2 + O2 -> 2 H2O",
          type: "reaction",
        },
      ],
      durationHintSec: 12,
    },
    {
      id: "s5",
      template: "example",
      narration:
        "Try methane burning. Balance carbon first, then hydrogen. Leave oxygen for last, because it stands alone.",
      onScreen: {
        heading: "Methane burning",
        given: [
          "$\\mathrm{CH_4}$ burns in $\\mathrm{O_2}$",
          "Makes $\\mathrm{CO_2}$ and $\\mathrm{H_2O}$",
        ],
        find: "The balanced equation",
      },
      math: [
        {
          display: "\\mathrm{CH_4} + 2\\mathrm{O_2} \\rightarrow \\mathrm{CO_2} + 2\\mathrm{H_2O}",
          check: "CH4 + 2 O2 -> CO2 + 2 H2O",
          type: "reaction",
        },
      ],
      durationHintSec: 10,
    },
    {
      id: "s6",
      template: "commonMistake",
      narration:
        "Never change the small numbers inside a formula. H two O two is hydrogen peroxide, not water. Only change the big numbers in front.",
      onScreen: {
        heading: "Common mistake",
        wrong: "$\\mathrm{H_2} + \\mathrm{O_2} \\rightarrow \\mathrm{H_2O_2}$",
        right: "$2\\mathrm{H_2} + \\mathrm{O_2} \\rightarrow 2\\mathrm{H_2O}$",
        why: "Changing a small number makes a different substance",
      },
      math: [],
      durationHintSec: 11,
    },
    {
      id: "s7",
      template: "recap",
      narration:
        "Recap. Count each atom on both sides. Change only the numbers in front. Keep single elements for last.",
      onScreen: {
        heading: "Recap",
        points: ["Count every atom", "Change only the numbers in front", "Do single elements last"],
      },
      math: [],
      durationHintSec: 8,
    },
  ],
  practiceQuestion: {
    question: "Balance $\\mathrm{N_2} + \\mathrm{H_2} \\rightarrow \\mathrm{NH_3}$.",
    answer:
      "$\\mathrm{N_2} + 3\\mathrm{H_2} \\rightarrow 2\\mathrm{NH_3}$: 2 N atoms and 6 H atoms on each side.",
  },
};

export const DEMO_SAMPLE = {
  title: "Sample lesson: slope of a line",
  level: "class10",
  subject: "math",
  assumedMeaning:
    "Demo mode — no AI key is set, so this is a sample lesson (slope of a line), not your doubt",
  scenes: [
    {
      id: "s1",
      template: "title",
      narration:
        "This is demo mode, so here is a sample lesson. Add an AI key to get a lesson on your own doubt. Today: the slope of a line.",
      onScreen: { heading: "Slope of a line", subheading: "Sample lesson (demo mode)" },
      math: [],
      durationHintSec: 12,
    },
    {
      id: "s2",
      template: "concept",
      narration:
        "Slope tells you how steep a line is. It's how much you go up for every step you go right.",
      onScreen: {
        heading: "Steepness",
        keywords: ["Rise", "Run", "Rise ÷ run"],
        analogy: "Climbing stairs: height per step",
      },
      math: [],
      durationHintSec: 12,
    },
    {
      id: "s3",
      template: "equationSteps",
      narration:
        "Take two points: two comma three, and four comma seven. Rise is seven minus three, four. Run is four minus two, two. Slope is four over two, which is two.",
      onScreen: { heading: "Through (2, 3) and (4, 7)", stepNotes: ["rise ÷ run"] },
      math: [
        { display: "m = \\frac{7 - 3}{4 - 2} = 2", check: "(7 - 3)/(4 - 2) = 2", type: "equality" },
      ],
      durationHintSec: 14,
    },
    {
      id: "s4",
      template: "graph",
      narration:
        "Here is the line. For every one step right, it goes up two. It passes through both our points.",
      onScreen: {
        heading: "The line",
        fn: "2*x - 1",
        label: "y = 2x - 1",
        xRange: [-1, 5],
        yRange: [-2, 9],
        points: [
          { x: 2, label: "(2, 3)" },
          { x: 4, label: "(4, 7)" },
        ],
      },
      math: [{ display: "y = 2x - 1", check: "y = 2*x - 1", type: "relation" }],
      durationHintSec: 12,
    },
    {
      id: "s5",
      template: "recap",
      narration: "Recap. Slope is rise over run. Pick two points, subtract, divide.",
      onScreen: {
        heading: "Recap",
        points: ["Slope = rise ÷ run", "$m = \\frac{y_2 - y_1}{x_2 - x_1}$"],
      },
      math: [],
      durationHintSec: 10,
    },
  ],
  practiceQuestion: {
    question: "Find the slope of the line through (1, 2) and (3, 8).",
    answer: "(8 − 2) ÷ (3 − 1) = 3.",
  },
};
