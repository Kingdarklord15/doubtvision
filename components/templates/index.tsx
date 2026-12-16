"use client";
import type { VerifiedScene } from "@/lib/schema/lesson";
import { CommonMistakeScene } from "./CommonMistakeScene";
import { DiagramScene } from "./DiagramScene";
import { ComparisonScene } from "./ComparisonScene";
import { ConceptScene } from "./ConceptScene";
import { EquationStepsScene } from "./EquationStepsScene";
import { ExampleScene } from "./ExampleScene";
import { GraphScene } from "./GraphScene";
import { RecapScene } from "./RecapScene";
import { TitleScene } from "./TitleScene";

/** Draws one scene on the board. Pictures fill the board exactly; text is centred and can scroll if it is long. */
export function SceneRenderer({ scene, progress }: { scene: VerifiedScene; progress: number }) {
  const isPicture = scene.template === "graph" || scene.template === "diagram";
  return (
    <div className={isPicture ? "h-full min-h-[17em]" : "grid min-h-full items-center"}>
      <Template scene={scene} progress={progress} />
    </div>
  );
}

/** Picks the component for the scene's template. */
function Template({ scene, progress }: { scene: VerifiedScene; progress: number }) {
  switch (scene.template) {
    case "title":
      return <TitleScene scene={scene} progress={progress} />;
    case "concept":
      return <ConceptScene scene={scene} progress={progress} />;
    case "equationSteps":
      return <EquationStepsScene scene={scene} progress={progress} />;
    case "graph":
      return <GraphScene scene={scene} progress={progress} />;
    case "comparison":
      return <ComparisonScene scene={scene} progress={progress} />;
    case "example":
      return <ExampleScene scene={scene} progress={progress} />;
    case "commonMistake":
      return <CommonMistakeScene scene={scene} progress={progress} />;
    case "recap":
      return <RecapScene scene={scene} progress={progress} />;
    case "diagram":
      return <DiagramScene scene={scene} progress={progress} />;
  }
}

export const TEMPLATE_LABEL: Record<VerifiedScene["template"], string> = {
  title: "Intro",
  concept: "Idea",
  equationSteps: "Steps",
  graph: "Graph",
  comparison: "Compare",
  example: "Example",
  commonMistake: "Mistake",
  recap: "Recap",
  diagram: "Diagram",
};
