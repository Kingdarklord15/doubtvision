"use client";
import { RichText } from "@/components/Tex";
import { Reveal, SceneColumn, type TemplateProps } from "./shared";

export function TitleScene({ scene, progress }: TemplateProps<"title">) {
  const { heading, subheading } = scene.onScreen;
  return (
    <SceneColumn>
      <h1 className="chalk-soft text-balance text-center font-hand text-[3em] leading-tight">
        <RichText text={heading} />
      </h1>
      {subheading && (
        <Reveal show={progress > 0.2} className="text-center text-[1.2em] text-chalk-yellow">
          <RichText text={subheading} />
        </Reveal>
      )}
    </SceneColumn>
  );
}
