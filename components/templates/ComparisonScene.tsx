"use client";
import { RichText } from "@/components/Tex";
import { Heading, MathList, Reveal, revealCount, type TemplateProps } from "./shared";

type Side = { title: string; items: string[] };

function Col({ side, accent, show }: { side: Side; accent: string; show: boolean }) {
  return (
    <Reveal show={show} className={`flex-1 rounded-xl border p-4 ${accent}`}>
      <h3 className="mb-3 text-center text-lg font-semibold">
        <RichText text={side.title} />
      </h3>
      <ul className="space-y-2 text-white/90">
        {side.items.map((it, i) => (
          <li key={i} className="flex gap-2">
            <span aria-hidden>•</span>
            <RichText text={it} />
          </li>
        ))}
      </ul>
    </Reveal>
  );
}

export function ComparisonScene({ scene, progress }: TemplateProps<"comparison">) {
  const { heading, left, right } = scene.onScreen;
  const shown = revealCount(2 + (scene.math.length ? 1 : 0), progress);
  return (
    <div className="flex h-full flex-col items-center justify-center gap-6">
      <Heading>
        <RichText text={heading} />
      </Heading>
      <div className="flex w-full max-w-3xl flex-col gap-4 sm:flex-row">
        <Col side={left} accent="border-teal-300/40 text-teal-100" show={shown >= 1} />
        <Col side={right} accent="border-amber-300/40 text-amber-100" show={shown >= 2} />
      </div>
      <MathList scene={scene} show={shown >= 3} />
    </div>
  );
}
