"use client";
import { RichText } from "@/components/Tex";
import { Heading, MathList, Reveal, SceneColumn, revealCount, type TemplateProps } from "./shared";

export function ExampleScene({ scene, progress }: TemplateProps<"example">) {
  const { heading, given, find, answer } = scene.onScreen;
  const total = 2 + (scene.math.length ? 1 : 0) + (answer ? 1 : 0);
  const shown = revealCount(total, progress);
  return (
    <SceneColumn>
      <Heading>
        <RichText text={heading} />
      </Heading>
      <dl className="flex flex-wrap justify-center gap-x-[2.5em] gap-y-[0.8em]">
        {given.length > 0 && (
          <Reveal show={shown >= 1}>
            <dt className="text-[0.85em] text-chalk-soft">Given</dt>
            {given.map((g, i) => (
              <dd key={i} className="text-[1.1em]">
                <RichText text={g} />
              </dd>
            ))}
          </Reveal>
        )}
        <Reveal show={shown >= 2}>
          <dt className="text-[0.85em] text-chalk-soft">Find</dt>
          <dd className="text-[1.1em]">
            <RichText text={find} />
          </dd>
        </Reveal>
      </dl>
      <MathList scene={scene} show={shown >= 3} />
      {answer && (
        <Reveal
          show={shown >= total}
          className="rounded-lg border-2 border-chalk-green px-[1em] py-[0.4em] text-[1.25em] text-chalk-green"
        >
          <RichText text={answer} />
        </Reveal>
      )}
    </SceneColumn>
  );
}
