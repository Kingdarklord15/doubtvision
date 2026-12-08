"use client";
import type { SceneVerification, StepResult } from "@/lib/schema/lesson";

const STEP_STYLE: Record<StepResult["status"], { label: string; cls: string; sr: string }> = {
  verified: { label: "✓ verified", cls: "text-emerald-300 border-emerald-400/40 bg-emerald-400/10", sr: "Verified by the math checker" },
  "units-ok": { label: "units ✓", cls: "text-sky-300 border-sky-400/40 bg-sky-400/10", sr: "Physics law; units checked" },
  reviewed: { label: "reviewed", cls: "text-sky-300 border-sky-400/40 bg-sky-400/10", sr: "Definition; reviewed, not machine-proven" },
  unverified: { label: "⚠ unverified", cls: "text-amber-300 border-amber-400/50 bg-amber-400/10", sr: "Not verified" },
};

export function StepBadge({ result }: { result?: StepResult }) {
  if (!result) return null;
  const s = STEP_STYLE[result.status];
  const tip = [...result.errors, ...result.details].join("\n");
  return (
    <span title={tip} className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${s.cls}`}>
      {s.label}
      <span className="sr-only">: {s.sr}</span>
    </span>
  );
}

export function SceneBadge({ v }: { v: SceneVerification }) {
  const map = {
    verified: { label: "✓ verified", cls: STEP_STYLE.verified.cls, tip: "Every equation in this scene passed the symbolic and numeric checks." },
    reviewed: { label: "reviewed", cls: STEP_STYLE.reviewed.cls, tip: "Checked by a separate reviewer. Conceptual content is reviewed, not machine-proven." },
    unverified: {
      label: "⚠ unverified",
      cls: STEP_STYLE.unverified.cls,
      tip: `Some checks did not pass:\n${v.issues.join("\n")}`,
    },
  }[v.badge];
  return (
    <span title={map.tip} className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${map.cls}`}>
      {map.label}
    </span>
  );
}
