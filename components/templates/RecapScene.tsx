"use client";
import { RichText } from "@/components/Tex";
import { Heading, MathList, Reveal, SceneColumn, revealCount, type TemplateProps } from "./shared";

export function RecapScene({ scene, progress }: TemplateProps<"recap">) {
  const { heading, points } = scene.onScreen;
  const shown = revealCount(points.length + (scene.math.length ? 1 : 0), progress);
  return (
    <SceneColumn>
      <Heading>
        <RichText text={heading} />
      </Heading>
      <ul className="space-y-[0.7em] text-[1.2em]">
        {points.map((p, i) => (
          <li key={i}>
            <Reveal show={i < shown} className="flex gap-[0.7em]">
              <span className="font-bold text-chalk-green" aria-hidden>
                ✓
              </span>
              <RichText text={p} />
            </Reveal>
          </li>
        ))}
      </ul>
      <MathList scene={scene} show={shown > points.length} />
    </SceneColumn>
  );
}
