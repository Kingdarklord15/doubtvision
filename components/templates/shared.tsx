"use client";
import type { ReactNode } from "react";
import { StepBadge } from "@/components/Badges";
import { Tex } from "@/components/Tex";
import type { VerifiedScene } from "@/lib/schema/lesson";

export interface TemplateProps<T extends VerifiedScene["template"] = VerifiedScene["template"]> {
  scene: Extract<VerifiedScene, { template: T }>;
  /** 0..1: how far the narration has got; used to reveal elements in sync with the voice. */
  progress: number;
}

/** How many of n elements should be visible at this narration progress (at least 1). */
export function revealCount(n: number, progress: number) {
  if (n <= 0) return 0;
  return Math.min(n, Math.max(1, Math.ceil(n * progress + 0.001)));
}

/** Fades in with a slight rise. The motion itself is in globals.css (.reveal). */
export function Reveal({
  show,
  children,
  className = "",
}: {
  show: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`reveal ${className}`} data-show={show} aria-hidden={!show}>
      {children}
    </div>
  );
}

/** Left-to-right "writing" effect for equations (.write in globals.css). */
export function WriteOn({
  show,
  children,
  className = "",
}: {
  show: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`write ${className}`} data-show={show} aria-hidden={!show}>
      {children}
    </div>
  );
}

/** Every template sits in this column: centred, with even gaps. Sizes are in em (see .stage-text). */
export function SceneColumn({ children }: { children: ReactNode }) {
  return (
    <div className="flex w-full flex-col items-center justify-center gap-[1.2em]">{children}</div>
  );
}

/** A scene's title in the teacher's handwriting, underlined with a quick stroke of chalk. */
export function Heading({ children }: { children: ReactNode }) {
  return (
    <h2 className="chalk-soft text-balance text-center font-hand text-[1.9em] leading-tight">
      {children}
      <svg
        viewBox="0 0 200 8"
        preserveAspectRatio="none"
        className="wipe mx-auto mt-[0.05em] block h-[0.22em] w-[min(100%,7em)]"
        aria-hidden
      >
        <path
          d="M2 5 C40 1 90 7 130 3 S180 4 198 2"
          fill="none"
          stroke="var(--color-chalk-yellow)"
          strokeWidth={3}
          strokeLinecap="round"
        />
      </svg>
    </h2>
  );
}

/** Any math items on a non-equation template, each with its badge. */
export function MathList({ scene, show }: { scene: VerifiedScene; show: boolean }) {
  if (!scene.math.length) return null;
  return (
    <div className="flex max-w-full flex-col items-center gap-[0.6em]">
      {scene.math.map((m, i) => (
        <WriteOn
          key={i}
          show={show}
          className="flex max-w-full flex-wrap items-center justify-center gap-3"
        >
          <span className="text-[1.25em]">
            <Tex math={m.display} />
          </span>
          <StepBadge result={scene.verification.steps[i]} />
        </WriteOn>
      ))}
    </div>
  );
}
