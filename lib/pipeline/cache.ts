import type { Lesson } from "@/lib/schema/lesson";

/**
 * A cached lesson is served only when every scene passed its checks (so a lesson
 * with a "⚠ unverified" scene gets a fresh attempt next time) and it was made in
 * the same mode (demo vs real provider).
 */
export function isServableLesson(lesson: Lesson | null | undefined, demo: boolean): lesson is Lesson {
  return !!lesson && !!lesson.demo === demo && lesson.scenes.length > 0 && lesson.scenes.every((s) => s.verification.badge !== "unverified");
}
