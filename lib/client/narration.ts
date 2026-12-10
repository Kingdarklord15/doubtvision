"use client";
/**
 * Narration engine: speaks a scene sentence by sentence so captions and
 * on-screen reveals can follow the voice, and so the player can advance
 * exactly when speech ends.
 *
 * Voices: browser Web Speech API (free, default), optional server TTS
 * (/api/tts), or "silent" mode that uses reading-speed timers.
 */

import { raceAudio, splitSentences } from "@/lib/narration-text";

export { splitSentences };

export type VoiceMode = "browser" | "server" | "silent";

/**
 * How long a scene waits for its natural-voice clip before using the browser
 * voice for that scene instead. Clips are normally pre-generated on the server
 * while the scene is checked, so a cached clip arrives well within this.
 */
export const SERVER_AUDIO_WAIT_MS = 1200;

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

/** Scores a voice: natural/neural voices first (much less robotic), Indian English preferred among equals. */
function voiceScore(v: SpeechSynthesisVoice): number {
  if (!v.lang.toLowerCase().startsWith("en")) return -1;
  let s = 0;
  if (/natural|neural|online/i.test(v.name)) s += 100; // Edge "Microsoft … Online (Natural)"
  else if (/google/i.test(v.name)) s += 60; // Chrome's Google voices
  else if (/premium|enhanced|siri/i.test(v.name)) s += 50; // Safari
  if (/en[-_]IN/i.test(v.lang)) s += 15;
  else if (/en[-_]GB/i.test(v.lang)) s += 8;
  else if (/en[-_]US/i.test(v.lang)) s += 5;
  if (/david|zira|mark|heera|ravi|desktop/i.test(v.name)) s -= 30; // old robotic Windows voices
  return s;
}

function pickVoice(): SpeechSynthesisVoice | null {
  if (cachedVoice) return cachedVoice;
  const voices = window.speechSynthesis?.getVoices() ?? [];
  if (!voices.length) return null; // not loaded yet
  cachedVoice = [...voices].sort((a, b) => voiceScore(b) - voiceScore(a)).find((v) => voiceScore(v) >= 0) ?? null;
  return cachedVoice;
}

/** Voices load asynchronously in Chrome; warm them up so the first sentence already uses a good one. */
export function preloadVoices() {
  if (!browserSpeechAvailable()) return;
  pickVoice();
  window.speechSynthesis.addEventListener?.("voiceschanged", () => {
    cachedVoice = undefined;
    pickVoice();
  });
}

/** Server TTS audio per scene, fetched ahead so the next scene starts without a gap. */
const audioCache = new Map<string, Promise<Blob>>();
function fetchAudio(text: string, lang = "en"): Promise<Blob> {
  let p = audioCache.get(text);
  if (!p) {
    p = fetch("/api/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, lang }) }).then((r) =>
      r.ok ? r.blob() : Promise.reject(new Error("tts")),
    );
    p.catch(() => audioCache.delete(text));
    audioCache.set(text, p);
    if (audioCache.size > 60) audioCache.delete(audioCache.keys().next().value as string);
  }
  return p;
}
/** Fetch a whole scene's narration ahead of time (one request per scene). */
export function prefetchAudio(sentences: string[], lang = "en") {
  if (sentences.length) fetchAudio(sentences.join(" "), lang).catch(() => {});
}

/**
 * Natural (server) voice: ONE audio clip per scene instead of one per sentence —
 * far fewer requests and no gaps. Captions follow the clip's playback position.
 * Falls back to the browser voice if the clip can't be fetched or played.
 */
function speakServer(opts: SpeakOptions): SpeakHandle {
  let cancelled = false;
  let audio: HTMLAudioElement | null = null;
  let inner: SpeakHandle | null = null;
  const rest = opts.sentences.slice(opts.startAt);
  const text = rest.join(" ");
  const total = text.length || 1;
  let acc = 0;
  const ends = rest.map((x) => (acc += x.length + 1) / total); // fraction of audio at each sentence end

  const viaBrowser = () => {
    if (cancelled || inner) return;
    inner = speak({ ...opts, mode: browserSpeechAvailable() ? "browser" : "silent" });
  };
  opts.onSentence(opts.startAt);
  // Don't stall the lesson on TTS: if this scene's clip isn't ready quickly, use the
  // browser voice for this scene (the clip keeps downloading for next time).
  raceAudio(fetchAudio(text, opts.lang || "en"), SERVER_AUDIO_WAIT_MS)
    .then(({ state, value: blob }) => {
      if (cancelled) return;
      if (state !== "ready" || !blob) return viaBrowser();
      audio = new Audio(URL.createObjectURL(blob));
      audio.playbackRate = opts.rate;
      let last = 0;
      audio.ontimeupdate = () => {
        if (!audio || !audio.duration) return;
        const f = audio.currentTime / audio.duration;
        const k = Math.max(0, ends.findIndex((e) => f < e));
        if (k !== last) {
          last = k;
          opts.onSentence(opts.startAt + k);
        }
      };
      audio.onended = () => !cancelled && opts.onEnd();
      audio.onerror = viaBrowser;
      audio.play().catch(viaBrowser);
    });
  return {
    cancel() {
      cancelled = true;
      audio?.pause();
      audio = null;
      inner?.cancel();
    },
  };
}

export function browserSpeechAvailable() {
  return typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";
}

/** Speaks sentences[startAt..] in order. Cancel stops without calling onEnd. */
export function speak(opts: SpeakOptions): SpeakHandle {
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  if (opts.mode === "server") return speakServer(opts);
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

    speakBrowser();

    function speakBrowser() {
    const u = new SpeechSynthesisUtterance(text);
    u.rate = opts.rate;
    u.lang = opts.lang === "en" || !opts.lang ? "en-IN" : opts.lang;
    const v = pickVoice();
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
    }
  };

  if (browserSpeechAvailable()) window.speechSynthesis.cancel();
  next(opts.startAt);

  return {
    cancel() {
      cancelled = true;
      if (timer) clearTimeout(timer);
      if (browserSpeechAvailable()) window.speechSynthesis.cancel();
    },
  };
}
