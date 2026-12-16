/** Compact text summaries of a lesson/scene for LLM context (keeps chat cheap). */
import type { Lesson, VerifiedScene } from "@/lib/schema/lesson";

export function sceneSummary(s: VerifiedScene | Lesson["scenes"][number], index?: number): string {
  const math = s.math.map((m) => `  ${m.display}`).join("\n");
  return [
    `${index !== undefined ? `Scene ${index + 1}` : "Scene"} [${s.template}] ${"heading" in s.onScreen ? s.onScreen.heading : ""}`,
    `  Narration: ${s.narration}`,
    math ? `  Math:\n${math}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function lessonSummary(
  lesson: Pick<Lesson, "title" | "level" | "assumedMeaning" | "scenes" | "practiceQuestion">,
): string {
  return [
    `Title: ${lesson.title} (level ${lesson.level})`,
    `Meaning: ${lesson.assumedMeaning}`,
    ...lesson.scenes.map((s, i) => sceneSummary(s, i)),
    `Practice: ${lesson.practiceQuestion.question} — Answer: ${lesson.practiceQuestion.answer}`,
  ]
    .join("\n")
    .slice(0, 4000);
}
