"use client";
import { StepBadge } from "@/components/Badges";
import { RichText, Tex } from "@/components/Tex";
import { Heading, WriteOn, revealCount, type TemplateProps } from "./shared";

export function EquationStepsScene({ scene, progress }: TemplateProps<"equationSteps">) {
  const shown = revealCount(scene.math.length, progress);
  return (
    <div className="flex h-full flex-col items-center justify-center gap-6">
      <Heading>
        <RichText text={scene.onScreen.heading} />
      </Heading>
      <ol className="flex w-full max-w-3xl flex-col gap-4">
        {scene.math.map((m, i) => (
          <li key={i}>
            <WriteOn show={i < shown} className="grid grid-cols-[1fr_auto] items-center gap-3 sm:grid-cols-[8rem_1fr_auto]">
              <span className="hidden text-right text-sm text-white/50 sm:block">{scene.onScreen.stepNotes?.[i] ?? ""}</span>
              <span className={`overflow-x-auto text-xl sm:text-2xl ${i === shown - 1 ? "text-white" : "text-white/70"}`}>
                <Tex math={m.display} />
              </span>
              <StepBadge result={scene.verification.steps[i]} />
            </WriteOn>
          </li>
        ))}
      </ol>
    </div>
  );
}
