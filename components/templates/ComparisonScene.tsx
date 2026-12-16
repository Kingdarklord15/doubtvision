"use client";
import { RichText } from "@/components/Tex";
import { Heading, MathList, Reveal, SceneColumn, revealCount, type TemplateProps } from "./shared";

function Side({
  title,
  items,
  color,
  show,
}: {
  title: string;
  items: string[];
  color: string;
  show: boolean;
}) {
  return (
    <Reveal show={show} className="flex-1">
      <h3 className={`mb-[0.5em] border-b-2 pb-[0.3em] text-[1.15em] font-bold ${color}`}>
        <RichText text={title} />
      </h3>
      <ul className="space-y-[0.4em]">
        {items.map((item, i) => (
          <li key={i}>
            <RichText text={item} />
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
    <SceneColumn>
      <Heading>
        <RichText text={heading} />
      </Heading>
      <div className="flex w-full max-w-[40em] gap-[2em]">
        <Side {...left} color="border-chalk-blue text-chalk-blue" show={shown >= 1} />
        <Side {...right} color="border-chalk-yellow text-chalk-yellow" show={shown >= 2} />
      </div>
      <MathList scene={scene} show={shown >= 3} />
    </SceneColumn>
  );
}
