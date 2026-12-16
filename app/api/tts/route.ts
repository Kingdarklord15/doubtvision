/**
 * POST /api/tts — OPTIONAL natural-sounding server text-to-speech (off by default).
 * Enable with TTS_PROVIDER=google (Gemini TTS, uses GOOGLE_GENERATIVE_AI_API_KEY),
 * TTS_PROVIDER=openai (uses OPENAI_API_KEY) or TTS_PROVIDER=elevenlabs
 * (ELEVENLABS_API_KEY + ELEVENLABS_VOICE_ID). These use your provider quota / are paid.
 * When off, the player uses the free browser Web Speech API.
 */
import { z } from "zod";
import { parseBody } from "@/lib/api";
import { getConfig } from "@/lib/config";
import { rateLimit, tooMany } from "@/lib/ratelimit";

const Body = z.object({ text: z.string().trim().min(1).max(800) });

export async function POST(req: Request) {
  const { tts, rateLimit: rlCfg } = getConfig();
  if (tts.provider === "none")
    return Response.json({ error: "Server TTS is disabled" }, { status: 404 });
  const rl = rateLimit(req, "tts", rlCfg.chatPerHour * 4);
  if (!rl.ok) return tooMany(rl.retryAfterSec);
  const body = await parseBody(req, Body);
  if (body instanceof Response) return body;

  if (tts.provider === "google") {
    try {
      const [{ generateSpeech }, { createGoogleGenerativeAI }] = await Promise.all([
        import("ai"),
        import("@ai-sdk/google"),
      ]);
      const google = createGoogleGenerativeAI({ apiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY });
      const result = await generateSpeech({
        model: google.speech(tts.googleModel),
        text: `Say clearly, like a friendly teacher: ${body.text}`,
        voice: tts.googleVoice,
        maxRetries: 1,
      });
      return new Response(new Uint8Array(result.audio.uint8Array), {
        headers: {
          "Content-Type": result.audio.mediaType || "audio/wav",
          "Cache-Control": "public, max-age=86400",
        },
      });
    } catch (e) {
      console.error("[tts] google", (e as Error).message);
      return Response.json({ error: "Voice service failed" }, { status: 502 });
    }
  }

  let upstream: Response;
  if (tts.provider === "openai") {
    upstream = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: tts.openaiModel,
        voice: tts.openaiVoice,
        input: body.text,
        response_format: "mp3",
      }),
    });
  } else {
    upstream = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(tts.elevenVoice)}`,
      {
        method: "POST",
        headers: {
          "xi-api-key": tts.elevenKey,
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
        },
        body: JSON.stringify({ text: body.text, model_id: "eleven_multilingual_v2" }),
      },
    );
  }
  if (!upstream.ok || !upstream.body) {
    console.error("[tts]", upstream.status, await upstream.text().catch(() => ""));
    return Response.json({ error: "Voice service failed" }, { status: 502 });
  }
  return new Response(upstream.body, {
    headers: { "Content-Type": "audio/mpeg", "Cache-Control": "public, max-age=86400" },
  });
}
