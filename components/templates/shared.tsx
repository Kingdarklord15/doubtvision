"use client";
import { motion, useReducedMotion } from "framer-motion";
import type { ReactNode } from "react";
import { StepBadge } from "@/components/Badges";
import { Tex } from "@/components/Tex";
import type { VerifiedScene } from "@/lib/schema/lesson";

export interface TemplateProps<T extends VerifiedScene["template"] = VerifiedScene["template"]> {
  scene: Extract<VerifiedScene, { template: T }>;
  /** 0..1 — how far the narration has got; used to reveal elements in sync with the voice. */
  progress: number;
}

/** How many of n elements should be visible at this narration progress (at least 1). */
export function revealCount(n: number, progress: number) {
  if (n <= 0) return 0;
  return Math.min(n, Math.max(1, Math.ceil(n * progress + 0.001)));
}

/** Fade + slight rise. Respects prefers-reduced-motion. */
export function Reveal({ show, children, delay = 0, className }: { show: boolean; children: ReactNode; delay?: number; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={false}
      animate={show ? { opacity: 1, y: 0 } : { opacity: 0, y: reduce ? 0 : 12 }}
      transition={{ duration: reduce ? 0 : 0.5, delay: show ? delay : 0, ease: "easeOut" }}
      aria-hidden={!show}
    >
      {children}
    </motion.div>
  );
}

/** Left-to-right "write-on" wipe for equations. */
export function WriteOn({ show, children, className }: { show: boolean; children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={false}
      animate={show ? { clipPath: "inset(0 0% 0 0)", opacity: 1 } : { clipPath: "inset(0 100% 0 0)", opacity: 0 }}
      transition={{ duration: reduce ? 0 : 0.9, ease: "easeInOut" }}
      aria-hidden={!show}
    >
      {children}
    </motion.div>
  );
}

export function Heading({ children }: { children: ReactNode }) {
  return <h2 className="text-center text-2xl font-semibold tracking-tight text-white sm:text-3xl">{children}</h2>;
}

/** Any math items on a non-equation template, each with its badge. */
export function MathList({ scene, show }: { scene: VerifiedScene; show: boolean }) {
  if (!scene.math.length) return null;
  return (
    <div className="flex flex-col items-center gap-2">
      {scene.math.map((m, i) => (
        <WriteOn key={i} show={show} className="flex flex-wrap items-center justify-center gap-3">
          <span className="text-xl text-white sm:text-2xl">
            <Tex math={m.display} />
          </span>
          <StepBadge result={scene.verification.steps[i]} />
        </WriteOn>
      ))}
    </div>
  );
}
