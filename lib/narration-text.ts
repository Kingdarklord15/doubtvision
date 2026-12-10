/**
 * Narration text helpers shared by the server (TTS pre-generation) and the
 * player, so both send byte-identical text to /api/tts and hit the same cache.
 */
export function splitSentences(text: string): string[] {
  return (text.match(/[^.!?]+[.!?]*["')\]]*\s*/g) ?? [text]).map((s) => s.trim()).filter(Boolean);
}

/** The text the player speaks for a scene from sentence `startAt` on (one audio clip per scene). */
export function narrationClipText(narration: string, startAt = 0): string {
  return splitSentences(narration).slice(startAt).join(" ");
}

export type AudioRace = "ready" | "timeout" | "error";

/**
 * Waits at most `ms` for scene audio. The player uses this to decide, per scene,
 * between the natural server voice and the browser voice: it never stalls a
 * lesson waiting for TTS.
 */
export function raceAudio<T>(audio: Promise<T>, ms: number): Promise<{ state: AudioRace; value?: T }> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ state: "timeout" }), ms);
    audio.then(
      (value) => {
        clearTimeout(timer);
        resolve({ state: "ready", value });
      },
      () => {
        clearTimeout(timer);
        resolve({ state: "error" });
      },
    );
  });
}
