/**
 * Server text-to-speech with caching (optional; TTS_PROVIDER=none disables it).
 *
 * - Audio is cached by hash(text + provider + voice + language): Supabase
 *   Storage bucket "tts-audio" when Supabase is configured, in memory otherwise
 *   (and always as a fast first level).
 * - The lesson pipeline calls warmSceneAudio() as soon as a scene's narration is
 *   final, so the clip is usually ready before the player asks /api/tts for it.
 *   Scene 1 goes first; at most TTS_CONCURRENCY clips are generated at once.
 * - Identical concurrent requests share one synthesis.
 */
import "server-only";
import { createHash } from "node:crypto";
import { getConfig } from "@/lib/config";
import { narrationClipText } from "@/lib/narration-text";
import type { Timing } from "@/lib/pipeline/timing";

export interface Audio {
  bytes: Uint8Array;
  mediaType: string;
}

type TtsCfg = ReturnType<typeof getConfig>["tts"];

export function ttsEnabled(): boolean {
  return getConfig().tts.provider !== "none";
}

function voiceId(tts: TtsCfg): string {
  switch (tts.provider) {
    case "google":
      return `google:${tts.googleModel}:${tts.googleVoice}`;
    case "openai":
      return `openai:${tts.openaiModel}:${tts.openaiVoice}`;
    case "elevenlabs":
      return `elevenlabs:${tts.elevenVoice}`;
    default:
      return "none";
  }
}

export function audioKey(text: string, language: string, tts: TtsCfg = getConfig().tts): string {
  return createHash("sha256").update(`${voiceId(tts)}\u0000${language}\u0000${text}`).digest("hex").slice(0, 32);
}

/* ---------- cache: memory (LRU by bytes) + optional Supabase Storage ---------- */

const MEMORY_BUDGET = 64 * 1024 * 1024;
const g = globalThis as unknown as { __dvAudio?: Map<string, Audio>; __dvAudioBytes?: number; __dvAudioInflight?: Map<string, Promise<Audio>> };
const memory = (g.__dvAudio ??= new Map<string, Audio>());
const inflight = (g.__dvAudioInflight ??= new Map<string, Promise<Audio>>());

function remember(key: string, a: Audio) {
  memory.delete(key);
  memory.set(key, a);
  g.__dvAudioBytes = (g.__dvAudioBytes ?? 0) + a.bytes.byteLength;
  while ((g.__dvAudioBytes ?? 0) > MEMORY_BUDGET && memory.size > 1) {
    const oldest = memory.keys().next().value as string;
    g.__dvAudioBytes! -= memory.get(oldest)!.bytes.byteLength;
    memory.delete(oldest);
  }
}

const BUCKET = "tts-audio";

async function storageGet(key: string): Promise<Audio | null> {
  const { supabase } = getConfig();
  if (!supabase.url || !supabase.serviceKey) return null;
  try {
    const { createClient } = await import("@supabase/supabase-js");
    const db = createClient(supabase.url, supabase.serviceKey, { auth: { persistSession: false } });
    const { data, error } = await db.storage.from(BUCKET).download(key);
    if (error || !data) return null;
    return { bytes: new Uint8Array(await data.arrayBuffer()), mediaType: data.type || "audio/mpeg" };
  } catch {
    return null;
  }
}

async function storagePut(key: string, a: Audio): Promise<void> {
  const { supabase } = getConfig();
  if (!supabase.url || !supabase.serviceKey) return;
  try {
    const { createClient } = await import("@supabase/supabase-js");
    const db = createClient(supabase.url, supabase.serviceKey, { auth: { persistSession: false } });
    await db.storage.from(BUCKET).upload(key, a.bytes, { contentType: a.mediaType, upsert: true });
  } catch (e) {
    console.error("[tts] storage upload failed:", (e as Error).message);
  }
}

/* ---------- synthesis ---------- */

async function synthesize(text: string, tts: TtsCfg): Promise<Audio> {
  if (tts.provider === "google") {
    const [{ generateSpeech }, { createGoogleGenerativeAI }] = await Promise.all([import("ai"), import("@ai-sdk/google")]);
    const google = createGoogleGenerativeAI({ apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY });
    const result = await generateSpeech({
      model: google.speech(tts.googleModel),
      text: `Say clearly, like a friendly teacher: ${text}`,
      voice: tts.googleVoice,
      maxRetries: 1,
    });
    return { bytes: new Uint8Array(result.audio.uint8Array), mediaType: result.audio.mediaType || "audio/wav" };
  }
  let upstream: Response;
  if (tts.provider === "openai") {
    upstream = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: tts.openaiModel, voice: tts.openaiVoice, input: text, response_format: "mp3" }),
    });
  } else if (tts.provider === "elevenlabs") {
    upstream = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(tts.elevenVoice)}`, {
      method: "POST",
      headers: { "xi-api-key": tts.elevenKey, "Content-Type": "application/json", Accept: "audio/mpeg" },
      body: JSON.stringify({ text, model_id: "eleven_multilingual_v2" }),
    });
  } else {
    throw new Error("Server TTS is disabled");
  }
  if (!upstream.ok) throw new Error(`voice service ${upstream.status}: ${(await upstream.text().catch(() => "")).slice(0, 200)}`);
  return { bytes: new Uint8Array(await upstream.arrayBuffer()), mediaType: "audio/mpeg" };
}

/** Cached audio for `text`, generating it once if needed. `synth` is injectable for tests. */
export async function getOrCreateAudio(
  text: string,
  language: string,
  opts: { synth?: (text: string) => Promise<Audio>; tts?: TtsCfg } = {},
): Promise<{ audio: Audio; cached: boolean }> {
  const tts = opts.tts ?? getConfig().tts;
  const key = audioKey(text, language, tts);
  const hit = memory.get(key);
  if (hit) return { audio: hit, cached: true };
  const pending = inflight.get(key);
  if (pending) return { audio: await pending, cached: true };
  const job = (async () => {
    const stored = await storageGet(key);
    if (stored) return stored;
    const a = await (opts.synth ?? ((t: string) => synthesize(t, tts)))(text);
    void storagePut(key, a);
    return a;
  })();
  inflight.set(key, job);
  try {
    const audio = await job;
    remember(key, audio);
    return { audio, cached: false };
  } finally {
    inflight.delete(key);
  }
}

/** Is a clip for this exact text already in memory? (tests / diagnostics) */
export function hasCachedAudio(text: string, language: string, tts?: TtsCfg): boolean {
  return memory.has(audioKey(text, language, tts ?? getConfig().tts));
}

/* ---------- pre-generation queue (scene 1 first) ---------- */

const queue: { priority: number; run: () => void }[] = [];
let running = 0;
const maxRunning = () => {
  const v = Number.parseInt(process.env.TTS_CONCURRENCY ?? "", 10);
  return Number.isFinite(v) && v > 0 ? v : 2;
};
function pump() {
  while (running < maxRunning() && queue.length) {
    queue.sort((a, b) => a.priority - b.priority);
    running++;
    queue.shift()!.run();
  }
}

/**
 * Starts generating a scene's narration clip (the exact text the player will
 * request). Never throws; resolves when the clip is cached or failed.
 */
export function warmSceneAudio(
  narration: string,
  language: string,
  sceneIndex: number,
  opts: { timing?: Timing; synth?: (text: string) => Promise<Audio>; tts?: TtsCfg } = {},
): Promise<void> {
  const tts = opts.tts ?? getConfig().tts;
  if (tts.provider === "none" && !opts.synth) return Promise.resolve();
  const text = narrationClipText(narration);
  if (!text) return Promise.resolve();
  return new Promise<void>((resolve) => {
    queue.push({
      priority: sceneIndex,
      run: () => {
        const end = opts.timing?.start("tts", { scene: sceneIndex });
        getOrCreateAudio(text, language, { synth: opts.synth, tts })
          .then(() => end?.())
          .catch((e) => {
            end?.({ error: (e as Error).message?.slice(0, 120) });
            console.error("[tts] warm failed:", (e as Error).message);
          })
          .finally(() => {
            running--;
            pump();
            resolve();
          });
      },
    });
    pump();
  });
}
