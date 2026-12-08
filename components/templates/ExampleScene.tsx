"use client";
import { RichText } from "@/components/Tex";
import { Heading, MathList, Reveal, revealCount, type TemplateProps } from "./shared";

export function ExampleScene({ scene, progress }: TemplateProps<"example">) {
  const { heading, given, find, answer } = scene.onScreen;
  const n = 2 + (scene.math.length ? 1 : 0) + (answer ? 1 : 0);
  const shown = revealCount(n, progress);
  return (
    <div className="flex h-full flex-col items-center justify-center gap-6">
      <Heading>
        <RichText text={heading} />
      </Heading>
      <div className="flex w-full max-w-2xl flex-col gap-4 sm:flex-row sm:justify-center">
        <Reveal show={shown >= 1} className="rounded-xl bg-white/5 px-5 py-3">
          <div className="mb-1 text-xs uppercase tracking-wider text-white/50">Given</div>
          <ul className="space-y-1 text-lg text-white">
            {given.map((g, i) => (
              <li key={i}>
                <RichText text={g} />
              </li>
            ))}
          </ul>
        </Reveal>
        <Reveal show={shown >= 2} className="rounded-xl bg-white/5 px-5 py-3">
          <div className="mb-1 text-xs uppercase tracking-wider text-white/50">Find</div>
          <div className="text-lg text-white">
            <RichText text={find} />
          </div>
        </Reveal>
      </div>
      <MathList scene={scene} show={shown >= 3} />
      {answer && (
        <Reveal show={shown >= n} className="rounded-xl border border-teal-300/40 px-5 py-2 text-xl text-teal-200">
          <RichText text={answer} />
        </Reveal>
      )}
    </div>
  );
}
