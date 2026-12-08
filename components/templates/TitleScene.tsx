"use client";
import { RichText } from "@/components/Tex";
import { Reveal, type TemplateProps } from "./shared";

export function TitleScene({ scene, progress }: TemplateProps<"title">) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-5 text-center">
      <Reveal show>
        <h1 className="text-3xl font-bold tracking-tight text-white sm:text-5xl">
          <RichText text={scene.onScreen.heading} />
        </h1>
      </Reveal>
      {scene.onScreen.subheading && (
        <Reveal show={progress > 0.2} delay={0.2}>
          <p className="text-lg text-amber-300 sm:text-xl">
            <RichText text={scene.onScreen.subheading} />
          </p>
        </Reveal>
      )}
    </div>
  );
}
