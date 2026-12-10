/**
 * Offline demo provider. Used automatically when no LLM API key is set, so the
 * app runs locally with zero setup. Responses are canned (as JSON strings) and
 * still pass through validation, checkers and the UI exactly like real output.
 * The UI shows a "Demo mode" banner whenever this provider is active.
 */
import { DEMO_DERIVATIVES, DEMO_KINEMATICS, DEMO_PRODUCT_RULE, DEMO_SAMPLE } from "./demo-lessons";
import { estimateTokens, type LlmClient, type LlmRequest } from "./types";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface DemoClarifyInput {
  doubt: string;
  history: string[];
}
interface DemoLessonInput {
  doubt: string;
  meaning: string;
  level: string;
}
interface DemoMiniInput {
  scene?: { template: string; math?: unknown[]; onScreen?: { heading?: string; keywords?: string[] } };
}

function normalise(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9^=+\-*/ ]+/g, " ").replace(/\s+/g, " ").trim();
}

function pickLesson(text: string) {
  const t = text.toLowerCase().replace(/\s+/g, "");
  if (/sin/.test(t) && /(x\^?2|x²)/.test(t)) return DEMO_PRODUCT_RULE;
  if (/u\+at|firstequationofmotion|v=u\+/.test(t)) return DEMO_KINEMATICS;
  if (/derivative|calculus|differentiat/.test(t)) return DEMO_DERIVATIVES;
  return DEMO_SAMPLE;
}

function clarify({ doubt, history }: DemoClarifyInput) {
  const d = normalise(doubt);
  const ambiguous = /^(please )?(explain |what is |what s )?(the )?(derivation|derive|derivations)$/.test(d);
  const calculusContext = history.some((h) => /derivative|differentiat|calculus|slope|d\/dx/i.test(h));
  if (ambiguous && !calculusContext) {
    return {
      status: "ambiguous",
      mostLikely: "Derivatives in calculus",
      options: ["Derivatives in calculus", "Deriving a maths/physics formula", "Derivation in grammar (word formation)"],
      subject: "math",
      canonicalTopic: "derivation",
    };
  }
  const physics = /(v ?= ?u|motion|velocity|acceleration|force|newton|momentum|energy)/.test(d);
  return {
    status: "clear",
    mostLikely: ambiguous ? "Derivatives in calculus" : doubt.trim().slice(0, 110),
    options: [],
    subject: physics ? "physics" : "math",
    canonicalTopic: ambiguous ? "derivatives in calculus" : d.slice(0, 110),
  };
}

type DemoLesson = typeof DEMO_PRODUCT_RULE | typeof DEMO_KINEMATICS | typeof DEMO_DERIVATIVES | typeof DEMO_SAMPLE;
type DemoScene = DemoLesson["scenes"][number] & { math?: { check: string }[]; onScreen: { heading?: string } };

function lessonFor(input: DemoLessonInput): DemoLesson {
  return pickLesson(`${input.meaning} ${input.doubt}`) as DemoLesson;
}

/** Outline built from a canned lesson: the stubs are the scenes after the title scene. */
function plan(input: DemoLessonInput) {
  const base = lessonFor(input);
  const { scenes, ...header } = base;
  const rest = (scenes as DemoScene[]).filter((s, i) => !(i === 0 && s.template === "title"));
  return {
    ...header,
    level: base === DEMO_SAMPLE ? base.level : input.level,
    language: "en",
    scenes: rest.map((s) => {
      const firstSentence = s.narration.split(/(?<=[.!?])\s/)[0] ?? "";
      const checks = (s.math ?? []).map((m) => m.check).slice(0, 4);
      return {
        id: s.id,
        template: s.template,
        goal: `${s.onScreen.heading ?? ""}: ${firstSentence}`.slice(0, 200),
        ...(checks.length ? { key_equations: checks } : {}),
        duration_s: Math.min(40, Math.max(3, s.durationHintSec)),
      };
    }),
  };
}

/** The canned scene for a stub (by id, else the title scene). */
function scene(input: DemoLessonInput & { stub: { id: string; template: string } }) {
  const scenes = lessonFor(input).scenes as DemoScene[];
  return scenes.find((s) => s.id === input.stub.id) ?? scenes.find((s) => s.template === input.stub.template) ?? scenes[0];
}

function miniScene({ scene }: DemoMiniInput) {
  if (scene?.math && scene.math.length > 0) {
    return {
      id: "mini",
      template: "equationSteps",
      narration: "Let's go through that again, slowly. Look at each line on its own. Each line follows from the one before.",
      onScreen: { heading: "One more time, slowly" },
      math: scene.math,
      durationHintSec: 12,
    };
  }
  return {
    id: "mini",
    template: "concept",
    narration: "Here's the same idea again, in fewer words. Focus on the key words on screen.",
    onScreen: {
      heading: scene?.onScreen?.heading ?? "The key idea",
      keywords: (scene?.onScreen?.keywords ?? ["Read the step again", "Ask a question if stuck"]).slice(0, 4),
    },
    math: [],
    durationHintSec: 9,
  };
}

function chatReply(req: LlmRequest): string {
  const last = req.messages?.[req.messages.length - 1]?.content.toLowerCase() ?? "";
  if (/simpl/.test(last)) {
    return (
      "Sure! Think of it in two parts:\n\n1. Find how each piece changes on its own.\n2. Add up the two effects.\n\n" +
      "For example:\n\n$$\\frac{d}{dx}\\left(x^{2}\\right) = 2x$$\n\nWhich part would you like me to slow down on?\n\n" +
      '```checks\n[{"display":"\\\\frac{d}{dx}\\\\left(x^{2}\\\\right) = 2x","check":"d/dx (x^2) = 2*x","type":"derivative"}]\n```'
    );
  }
  if (/example/.test(last)) {
    return (
      "Here's one more:\n\n$$\\frac{d}{dx}\\left(x^{3}\\cos x\\right) = 3x^{2}\\cos x - x^{3}\\sin x$$\n\n" +
      "Same rule: differentiate one part, keep the other, then swap and add.\n\n" +
      '```checks\n[{"display":"\\\\frac{d}{dx}\\\\left(x^{3}\\\\cos x\\\\right) = 3x^{2}\\\\cos x - x^{3}\\\\sin x","check":"d/dx (x^3*cos(x)) = 3*x^2*cos(x) - x^3*sin(x)","type":"derivative"}]\n```'
    );
  }
  if (/practice/.test(last)) {
    return "Try this: find $\\frac{d}{dx}\\left(x \\sin x\\right)$. Tell me your answer and I'll check it!";
  }
  return (
    "(Demo mode — add an AI key for real answers.) Good question! In this lesson the key idea is to go one " +
    "step at a time. Try a quick-action chip below, or ask about a specific step."
  );
}

/** The demo provider's canned reply for a request (no delay). Also used by the benchmark's simulated provider. */
export function demoReply(req: LlmRequest): string {
  switch (req.task) {
    case "clarify":
      return JSON.stringify(clarify(req.demoInput as DemoClarifyInput));
    case "plan":
      return JSON.stringify(plan(req.demoInput as DemoLessonInput));
    case "scene":
      return JSON.stringify(scene(req.demoInput as DemoLessonInput & { stub: { id: string; template: string } }));
    case "lesson": {
      const input = req.demoInput as DemoLessonInput;
      const base = pickLesson(`${input.meaning} ${input.doubt}`);
      const isSample = base === DEMO_SAMPLE;
      return JSON.stringify({ ...base, level: isSample ? base.level : input.level });
    }
    case "review":
      return JSON.stringify({ pass: true, issues: [] });
    case "repair":
      // The demo cannot really fix a scene; returning it unchanged lets the
      // pipeline show the honest "⚠ unverified" label.
      return JSON.stringify((req.demoInput as { scene: unknown }).scene);
    case "miniScene":
      return JSON.stringify(miniScene(req.demoInput as DemoMiniInput));
    case "chat":
      return chatReply(req);
  }
}

function reportEstimate(req: LlmRequest, text: string) {
  req.onUsage?.({
    model: "demo",
    inputTokens: estimateTokens(req.instructions + (req.prompt ?? "") + (req.messages ?? []).map((m) => m.content).join("")),
    outputTokens: estimateTokens(text),
    estimated: true,
  });
}

export function createDemoClient(): LlmClient {
  async function generate(req: LlmRequest): Promise<string> {
    await sleep(250);
    const text = demoReply(req);
    reportEstimate(req, text);
    return text;
  }

  return {
    name: "demo",
    modelFor: () => "demo",
    generate,
    async *stream(req) {
      const text = await generate(req);
      // Lessons stream quickly (like a fast model); chat streams at reading pace.
      const step = req.task === "chat" ? 12 : 60;
      for (let i = 0; i < text.length; i += step) {
        await sleep(req.task === "chat" ? 15 : 8);
        yield text.slice(i, i + step);
      }
    },
  };
}
