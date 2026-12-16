import { describe, expect, it } from "vitest";
import { narrationClipText, raceAudio, splitSentences } from "@/lib/narration-text";
import { getOrCreateAudio, hasCachedAudio, warmSceneAudio, type Audio } from "@/lib/tts";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const TTS = {
  provider: "openai" as const,
  googleModel: "",
  googleVoice: "",
  openaiModel: "m",
  openaiVoice: `v-${Math.random()}`, // fresh voice → fresh cache keys per test run
  elevenKey: "",
  elevenVoice: "",
};
const fakeAudio = (t: string): Audio => ({ bytes: new TextEncoder().encode(t), mediaType: "audio/mpeg" });

describe("server TTS cache", () => {
  it("pre-generates the exact clip the player will request, then serves it from cache", async () => {
    const calls: string[] = [];
    const synth = async (t: string) => (calls.push(t), fakeAudio(t));
    const narration = "Here is the curve. Where it is flat, the slope is zero!  So the slope there is zero.";
    await warmSceneAudio(narration, "en", 0, { synth, tts: TTS });
    // The player asks for splitSentences(narration).join(" ") — same text, same key.
    const playerText = splitSentences(narration).join(" ");
    expect(narrationClipText(narration)).toBe(playerText);
    expect(hasCachedAudio(playerText, "en", TTS)).toBe(true);
    const again = await getOrCreateAudio(playerText, "en", { synth, tts: TTS });
    expect(again.cached).toBe(true);
    expect(calls).toEqual([playerText]);
  });

  it("keys audio by text + voice + language", async () => {
    const synth = async (t: string) => fakeAudio(t);
    await getOrCreateAudio("Same words.", "en", { synth, tts: TTS });
    expect(hasCachedAudio("Same words.", "en", TTS)).toBe(true);
    expect(hasCachedAudio("Same words.", "en", { ...TTS, openaiVoice: `${TTS.openaiVoice}-other` })).toBe(false);
  });

  it("identical concurrent requests share one synthesis", async () => {
    let n = 0;
    const synth = async (t: string) => (n++, await sleep(20), fakeAudio(t));
    const [a, b] = await Promise.all([getOrCreateAudio("Shared clip.", "en", { synth, tts: TTS }), getOrCreateAudio("Shared clip.", "en", { synth, tts: TTS })]);
    expect(n).toBe(1);
    expect(a.audio.bytes).toEqual(b.audio.bytes);
  });

  it("scene 1's audio is generated first when several scenes queue up", async () => {
    process.env.TTS_CONCURRENCY = "1";
    const order: number[] = [];
    const synth = (i: number) => async (t: string) => (order.push(i), await sleep(5), fakeAudio(t));
    // A long job occupies the single slot; then scenes 4, 3 and 0 queue.
    const busy = warmSceneAudio("Busy clip one.", "en", 9, { synth: synth(9), tts: TTS });
    const jobs = [3, 2, 0].map((i) => warmSceneAudio(`Scene ${i} text.`, "en", i, { synth: synth(i), tts: TTS }));
    await Promise.all([busy, ...jobs]);
    delete process.env.TTS_CONCURRENCY;
    expect(order).toEqual([9, 0, 2, 3]);
  });
});

describe("player voice fallback", () => {
  it("uses the clip when it is ready in time", async () => {
    const r = await raceAudio(Promise.resolve("clip"), 50);
    expect(r).toEqual({ state: "ready", value: "clip" });
  });

  it("falls back to the browser voice when the clip isn't ready in time", async () => {
    const slow = sleep(200).then(() => "clip");
    const t0 = performance.now();
    const r = await raceAudio(slow, 30);
    expect(r.state).toBe("timeout");
    expect(performance.now() - t0).toBeLessThan(150); // did not wait for the clip
  });

  it("falls back when the voice service fails", async () => {
    expect((await raceAudio(Promise.reject(new Error("502")), 50)).state).toBe("error");
  });
});
