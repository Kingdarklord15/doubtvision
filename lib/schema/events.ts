/** NDJSON events streamed by /api/lesson (one JSON object per line). Shared by server and client. */
import type { Lesson, VerifiedScene } from "./lesson";

export type LessonStage = "cache" | "writing" | "checking" | "reviewing" | "ready";

export type LessonEvent =
  | { type: "status"; stage: LessonStage; message: string }
  /** Sent when the header is known, and again at the end with the practice question. sceneCount only when known. */
  | { type: "meta"; lesson: Omit<Lesson, "scenes">; sceneCount?: number }
  | { type: "scene"; index: number; scene: VerifiedScene }
  | { type: "done"; lessonId: string; cached: boolean; sceneCount: number }
  | { type: "error"; message: string };
