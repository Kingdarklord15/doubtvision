"use client";
import { StepBadge } from "@/components/Badges";
import { RichText, Tex } from "@/components/Tex";
import { Heading, SceneColumn, WriteOn, revealCount, type TemplateProps } from "./shared";

export function EquationStepsScene({ scene, progress }: TemplateProps<"equationSteps">) {
  const { heading, stepNotes } = scene.onScreen;
  const shown = revealCount(scene.math.length, progress);
  return (
    <SceneColumn>
      <Heading>
        <RichText text={heading} />
      </Heading>
      <ol className="flex w-full max-w-[34em] flex-col gap-[0.9em]">
        {scene.math.map((m, i) => (
          <li key={i}>
            <WriteOn show={i < shown} className="flex flex-wrap items-center gap-x-[0.8em] gap-y-1">
              {/* The newest line is bright; earlier lines step back a little. */}
              <span
                className={`max-w-full flex-auto overflow-x-auto py-1 text-[1.35em] ${i === shown - 1 ? "" : "text-chalk/75"}`}
              >
                <Tex math={m.display} />
              </span>
              {stepNotes?.[i] && (
                <span className="text-[0.85em] text-chalk-yellow">
                  <RichText text={stepNotes[i]} />
                </span>
              )}
              <StepBadge result={scene.verification.steps[i]} />
            </WriteOn>
          </li>
        ))}
      </ol>
    </SceneColumn>
  );
}
