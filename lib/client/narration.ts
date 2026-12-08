"use client";
/**
 * Narration engine: speaks a scene sentence by sentence so captions and
 * on-screen reveals can follow the voice, and so the player can advance
 * exactly when speech ends.
 *
 * Voices: browser Web Speech API (free, default), optional server TTS
 * (/api/tts), or "silent" mode that uses reading-speed timers.
 */

export type VoiceMode = "browser" | "server" | "silent";

export function splitSentences(text: string): string[] {
  return (text.match(/[^.!?]+[.!?]*["')\]]*\s*/g) ?? [text]).map((s) => s.trim()).filter(Boolean);
}

/** Reading time for silent mode / fallback (≈ 2.6 words per second at 1×). */
export function estimateMs(sentence: string, rate: number) {
  const words = sentence.split(/\s+/).filter(Boolean).length;
  return Math.max(1200, (words / 2.6) * 1000) / rate;
}

export interface SpeakHandle {
  cancel(): void;
}

interface SpeakOptions {
  sentences: string[];
  startAt: number;
  rate: number;
  mode: VoiceMode;
  lang?: string;
  onSentence(index: number): void;
  onEnd(): void;
}

let cachedVoice: SpeechSynthesisVoice | null | undefined;
function pickVoice(lang: string): SpeechSynthesisVoice | null {
  if (cachedVoice !== undefined) return cachedVoice;
  const voices = window.speechSynthesis?.getVoices() ?? [];
  if (!voices.length) return null; // not loaded yet; try again next time
  cachedVoice =
    voices.find((v) => v.lang === "en-IN") ??
    voices.find((v) => v.lang.startsWith(lang) && /natural|google|neural/i.test(v.name)) ??
    voices.find((v) => v.lang.startsWith(lang)) ??
    null;
  return cachedVoice;
}

export function browserSpeechAvailable() {
  return typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";
}

/** Speaks sentences[startAt..] in order. Cancel stops without calling onEnd. */
export function speak(opts: SpeakOptions): SpeakHandle {
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let audio: HTMLAudioElement | null = null;
  const mode = opts.mode === "browser" && !browserSpeechAvailable() ? "silent" : opts.mode;

  const next = (i: number) => {
    if (cancelled) return;
    if (i >= opts.sentences.length) return opts.onEnd();
    opts.onSentence(i);
    const text = opts.sentences[i];
    const fallback = () => {
      timer = setTimeout(() => next(i + 1), estimateMs(text, opts.rate));
    };

    if (mode === "silent") return fallback();

    if (mode === "server") {
      fetch("/api/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) })
        .then((r) => (r.ok ? r.blob() : Promise.reject(new Error("tts"))))
        .then((blob) => {
          if (cancelled) return;
          audio = new Audio(URL.createObjectURL(blob));
          audio.playbackRate = opts.rate;
          audio.onended = () => next(i + 1);
          audio.onerror = fallback;
          audio.play().catch(fallback);
        })
        .catch(() => !cancelled && fallback());
      return;
    }

    const u = new SpeechSynthesisUtterance(text);
    u.rate = opts.rate;
    u.lang = opts.lang === "en" || !opts.lang ? "en-IN" : opts.lang;
    const v = pickVoice("en");
    if (v) u.voice = v;
    // Safety net: some browsers never fire onend (or fire it twice).
    let done = false;
    const startedAt = performance.now();
    const expected = estimateMs(text, opts.rate);
    const finish = () => {
      if (done || cancelled) return;
      done = true;
      if (timer) clearTimeout(timer);
      // If speech "ended" implausibly fast (no voices installed, synthesis failed),
      // keep the scene on screen for normal reading time instead of racing ahead.
      const elapsed = performance.now() - startedAt;
      const minimum = expected * 0.35;
      if (elapsed < minimum) timer = setTimeout(() => !cancelled && next(i + 1), expected - elapsed);
      else next(i + 1);
    };
    u.onend = finish;
    u.onerror = (e) => {
      if ((e as SpeechSynthesisErrorEvent).error === "interrupted" || (e as SpeechSynthesisErrorEvent).error === "canceled") return;
      finish();
    };
    timer = setTimeout(finish, estimateMs(text, opts.rate) * 2.5 + 3000);
    window.speechSynthesis.speak(u);
  };

  if (mode === "browser") window.speechSynthesis.cancel();
  next(opts.startAt);

  return {
    cancel() {
      cancelled = true;
      if (timer) clearTimeout(timer);
      if (audio) {
        audio.pause();
        audio = null;
      }
      if (mode === "browser") window.speechSynthesis.cancel();
    },
  };
}
