"use client";
import { RichText } from "@/components/Tex";
import { Reveal, SceneColumn, type TemplateProps } from "./shared";

export function TitleScene({ scene, progress }: TemplateProps<"title">) {
  const { heading, subheading } = scene.onScreen;
  return (
    <SceneColumn>
      <h1 className="text-balance text-center text-[2.4em] font-extrabold leading-tight tracking-tight">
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
