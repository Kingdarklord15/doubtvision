/**
 * FUTURE: "Download MP4" via Manim on a Python worker. NOT BUILT in the MVP.
 *
 * Intended design:
 *  1. POST /api/export/mp4 { lessonId } → enqueue a job (e.g. Supabase table or a queue).
 *  2. A Python worker pulls the job, maps each scene template to a Manim Scene
 *     class (same JSON schema), renders narration audio with server TTS, muxes,
 *     uploads to storage, and marks the job done with a URL.
 *  3. GET /api/export/mp4?job=... → { status, url }.
 * The interface below is what the route will call; swap the stub for a real queue.
 */
import type { Lesson } from "@/lib/schema/lesson";

export interface Mp4ExportJob {
  jobId: string;
  lessonId: string;
  status: "queued" | "rendering" | "done" | "failed";
  url?: string;
  error?: string;
}

export interface Mp4Exporter {
  enqueue(lesson: Lesson): Promise<Mp4ExportJob>;
  status(jobId: string): Promise<Mp4ExportJob | null>;
}

export const mp4Exporter: Mp4Exporter | null = null; // not implemented yet
