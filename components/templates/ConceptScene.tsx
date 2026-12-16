"use client";
import { RichText, Tex } from "@/components/Tex";
import {
  Heading,
  MathList,
  Reveal,
  SceneColumn,
  WriteOn,
  revealCount,
  type TemplateProps,
} from "./shared";

export function ConceptScene({ scene, progress }: TemplateProps<"concept">) {
  const { heading, keywords, formula, analogy } = scene.onScreen;
  const items =
    keywords.length + (formula ? 1 : 0) + (analogy ? 1 : 0) + (scene.math.length ? 1 : 0);
  const shown = revealCount(items + 1, progress) - 1; // heading is always first

  // Order of appearance: analogy, keywords, formula, math.
  const firstKeyword = analogy ? 1 : 0;
  const formulaAt = firstKeyword + keywords.length;
  const mathAt = formulaAt + (formula ? 1 : 0);

  return (
    <SceneColumn>
      <Heading>
        <RichText text={heading} />
      </Heading>
      {analogy && (
        <Reveal show={shown > 0} className="text-center text-chalk-yellow">
          Think of it like this: <RichText text={analogy} />
        </Reveal>
      )}
      <ul className="flex flex-wrap justify-center gap-[0.7em]">
        {keywords.map((word, i) => (
          <li key={i}>
            <Reveal
              show={shown > firstKeyword + i}
              className="rounded-lg border-2 border-chalk/35 px-[0.9em] py-[0.4em] text-[1.05em]"
            >
              <RichText text={word} />
            </Reveal>
          </li>
        ))}
      </ul>
      {formula && (
        <WriteOn show={shown > formulaAt} className="text-[1.6em] text-chalk-blue">
          <Tex math={formula} display />
        </WriteOn>
      )}
      <MathList scene={scene} show={shown > mathAt} />
    </SceneColumn>
  );
}
