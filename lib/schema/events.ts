/** NDJSON events streamed by /api/lesson (one JSON object per line). Shared by server and client. */
import type { Lesson, VerifiedScene } from "./lesson";

export type LessonStage = "cache" | "writing" | "checking" | "reviewing" | "ready";

export type LessonEvent =
  | { type: "status"; stage: LessonStage; message: string }
  | { type: "meta"; lesson: Omit<Lesson, "scenes">; sceneCount: number }
  | { type: "scene"; index: number; scene: VerifiedScene }
  | { type: "done"; lessonId: string; cached: boolean }
  | { type: "error"; message: string };
