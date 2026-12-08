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

/** Renders one scene with the component for its template. */
export function SceneRenderer({ scene, progress }: { scene: VerifiedScene; progress: number }) {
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
