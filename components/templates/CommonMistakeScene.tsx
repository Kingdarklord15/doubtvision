"use client";
import { RichText } from "@/components/Tex";
import { Heading, MathList, Reveal, revealCount, type TemplateProps } from "./shared";

export function CommonMistakeScene({ scene, progress }: TemplateProps<"commonMistake">) {
  const { heading, wrong, right, why } = scene.onScreen;
  const shown = revealCount(3 + (scene.math.length ? 1 : 0), progress);
  return (
    <div className="flex h-full flex-col items-center justify-center gap-5">
      <Heading>
        <RichText text={heading} />
      </Heading>
      <Reveal show={shown >= 1} className="w-full max-w-2xl rounded-xl border border-rose-400/40 bg-rose-400/5 px-5 py-3">
        <span className="mr-2 font-semibold text-rose-300" aria-label="Wrong">
          ✗
        </span>
        <span className="text-lg text-white/90 line-through decoration-rose-400/70">
          <RichText text={wrong} />
        </span>
      </Reveal>
      <Reveal show={shown >= 2} className="w-full max-w-2xl rounded-xl border border-teal-300/40 bg-teal-300/5 px-5 py-3">
        <span className="mr-2 font-semibold text-teal-300" aria-label="Right">
          ✓
        </span>
        <span className="text-lg text-white">
          <RichText text={right} />
        </span>
      </Reveal>
      <Reveal show={shown >= 3} className="text-amber-200">
        <RichText text={why} />
      </Reveal>
      <MathList scene={scene} show={shown >= 4} />
    </div>
  );
}
