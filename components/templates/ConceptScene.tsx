"use client";
import { RichText, Tex } from "@/components/Tex";
import { Heading, MathList, Reveal, WriteOn, revealCount, type TemplateProps } from "./shared";

export function ConceptScene({ scene, progress }: TemplateProps<"concept">) {
  const { heading, keywords, formula, analogy } = scene.onScreen;
  const items = keywords.length + (formula ? 1 : 0) + (analogy ? 1 : 0) + (scene.math.length ? 1 : 0);
  const shown = revealCount(items + 1, progress) - 1; // heading is always first
  let k = 0;
  const next = () => k++ < shown;

  return (
    <div className="flex h-full flex-col items-center justify-center gap-6">
      <Heading>
        <RichText text={heading} />
      </Heading>
      {analogy && (
        <Reveal show={next()} className="rounded-xl border border-amber-300/30 px-4 py-2 text-amber-200">
          <span aria-hidden>💡 </span>
          {analogy}
        </Reveal>
      )}
      <ul className="flex flex-wrap justify-center gap-3">
        {keywords.map((kw, i) => (
          <Reveal key={i} show={next()}>
            <li className="rounded-full bg-white/10 px-4 py-2 text-base text-white sm:text-lg">
              <RichText text={kw} />
            </li>
          </Reveal>
        ))}
      </ul>
      {formula && (
        <WriteOn show={next()} className="text-2xl text-teal-200 sm:text-3xl">
          <Tex math={formula} display />
        </WriteOn>
      )}
      <MathList scene={scene} show={next()} />
    </div>
  );
}
