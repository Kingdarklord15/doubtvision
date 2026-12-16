"use client";
import type { SceneVerification, StepResult } from "@/lib/schema/lesson";

const OK = "border-ok/50 bg-ok/10 text-ok";
const INFO = "border-info/50 bg-info/10 text-info";
const WARN = "border-warn/60 bg-warn/10 text-warn";

const STEP: Record<StepResult["status"], { label: string; look: string; meaning: string }> = {
  verified: { label: "✓ verified", look: OK, meaning: "Checked by the maths and reaction checker" },
  "units-ok": { label: "units ✓", look: INFO, meaning: "A law of science; its units were checked" },
  reviewed: {
    label: "reviewed",
    look: INFO,
    meaning: "A definition; reviewed, not machine-proven",
  },
  unverified: { label: "⚠ unverified", look: WARN, meaning: "Not verified" },
};

export function StepBadge({ result }: { result?: StepResult }) {
  if (!result) return null;
  const s = STEP[result.status];
  return (
    <span
      title={[...result.errors, ...result.details].join("\n")}
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-sm font-semibold ${s.look}`}
    >
      {s.label}
      <span className="sr-only">: {s.meaning}</span>
    </span>
  );
}

export function SceneBadge({ v }: { v: SceneVerification }) {
  const { label, look, tip } = {
    verified: {
      label: "✓ verified",
      look: OK,
      tip: "Every equation in this scene passed the checker.",
    },
    reviewed: {
      label: "reviewed",
      look: INFO,
      tip: "Read by a second, stricter AI reviewer. Ideas are reviewed, not machine-proven.",
    },
    checking: { label: "checking…", look: INFO, tip: "The reviewer is still reading this title." },
    unverified: {
      label: "⚠ unverified",
      look: WARN,
      tip: `Some checks did not pass:\n${v.issues.join("\n")}`,
    },
  }[v.badge];
  return (
    <span
      title={tip}
      className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-sm font-semibold ${look}`}
    >
      {label}
    </span>
  );
}
