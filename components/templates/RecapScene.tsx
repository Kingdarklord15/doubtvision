"use client";
import { RichText } from "@/components/Tex";
import { Heading, MathList, Reveal, revealCount, type TemplateProps } from "./shared";

export function RecapScene({ scene, progress }: TemplateProps<"recap">) {
  const { heading, points } = scene.onScreen;
  const shown = revealCount(points.length + (scene.math.length ? 1 : 0), progress);
  return (
    <div className="flex h-full flex-col items-center justify-center gap-6">
      <Heading>
        <RichText text={heading} />
      </Heading>
      <ol className="w-full max-w-xl space-y-3">
        {points.map((p, i) => (
          <Reveal key={i} show={i < shown}>
            <li className="flex items-baseline gap-3 text-lg text-white sm:text-xl">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-300 text-sm font-bold text-black">
                {i + 1}
              </span>
              <RichText text={p} />
            </li>
          </Reveal>
        ))}
      </ol>
      <MathList scene={scene} show={shown > points.length} />
    </div>
  );
}
