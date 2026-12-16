"use client";
import { RichText } from "@/components/Tex";
import { Heading, MathList, Reveal, SceneColumn, revealCount, type TemplateProps } from "./shared";

export function CommonMistakeScene({ scene, progress }: TemplateProps<"commonMistake">) {
  const { heading, wrong, right, why } = scene.onScreen;
  const shown = revealCount(3 + (scene.math.length ? 1 : 0), progress);
  return (
    <SceneColumn>
      <Heading>
        <RichText text={heading} />
      </Heading>
      <div className="space-y-[0.9em] text-[1.2em]">
        <Reveal show={shown >= 1} className="flex gap-[0.7em]">
          <span className="font-bold text-chalk-pink">
            <span aria-hidden>✗</span>
            <span className="sr-only">Wrong:</span>
          </span>
          <span className="line-through decoration-chalk-pink decoration-2">
            <RichText text={wrong} />
          </span>
        </Reveal>
        <Reveal show={shown >= 2} className="flex gap-[0.7em]">
          <span className="font-bold text-chalk-green">
            <span aria-hidden>✓</span>
            <span className="sr-only">Right:</span>
          </span>
          <RichText text={right} />
        </Reveal>
      </div>
      <Reveal show={shown >= 3} className="text-center text-chalk-yellow">
        <RichText text={why} />
      </Reveal>
      <MathList scene={scene} show={shown >= 4} />
    </SceneColumn>
  );
}
