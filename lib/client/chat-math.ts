/**
 * Helpers for checking math in chat replies.
 * The tutor ends replies with a ```checks JSON block (see lib/prompts/chat.ts).
 */
import type { MathItem, StepResult } from "@/lib/schema/lesson";

const FENCE = "```checks";

/** Text to show while streaming: everything before the checks block. */
export function visibleText(raw: string): string {
  const i = raw.indexOf(FENCE);
  if (i >= 0) return raw.slice(0, i).trimEnd();
  // Hide a partially streamed fence opener at the very end ("``", "```che"…)
  return raw.replace(/`{1,3}c?h?e?c?k?s?$/, "").trimEnd();
}

export function extractChecks(raw: string): MathItem[] {
  const m = raw.match(/```checks\s*([\s\S]*?)(```|$)/);
  if (!m) return [];
  try {
    const arr = JSON.parse(m[1].trim());
    if (!Array.isArray(arr)) return [];
    return arr
      .filter(
        (x) =>
          x &&
          typeof x.display === "string" &&
          typeof x.check === "string" &&
          typeof x.type === "string",
      )
      .filter((x) =>
        ["equality", "derivative", "simplify", "solve", "relation", "reaction"].includes(x.type),
      )
      .slice(0, 8)
      .map((x) => ({
        display: x.display.slice(0, 400),
        check: x.check.slice(0, 400),
        type: x.type,
      }));
  } catch {
    return [];
  }
}

const REACTION = /\\(?:mathrm|ce)\b.*(?:rightarrow|rightleftharpoons|->|<=>)/;

/** Equations (math containing "=") and chemical reactions shown in the reply. */
export function equationsIn(text: string): string[] {
  const out: string[] = [];
  const re = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const tex = (m[1] ?? m[2]).trim();
    if (/(^|[^<>!\\])=(?!>)/.test(tex) || REACTION.test(tex)) out.push(tex);
  }
  return [...new Set(out)];
}

const norm = (s: string) => s.replace(/\\left|\\right|\\,|\\;|\\!|\s+/g, "").replace(/[{}]/g, "");

export interface ChatMathRow {
  display: string;
  result?: StepResult;
}

/** Pairs every equation in the reply with its check result; unmatched equations stay unverified. */
export function matchResults(
  text: string,
  items: MathItem[],
  results: StepResult[],
): ChatMathRow[] {
  const shown = equationsIn(text);
  return shown.map((display) => {
    const k = items.findIndex((it) => norm(it.display) === norm(display));
    return {
      display,
      result:
        k >= 0 && results[k]
          ? results[k]
          : {
              status: "unverified",
              details: [],
              errors: ["No machine-checkable version was provided for this equation."],
            },
    };
  });
}
