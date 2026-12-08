/** GET /api/config — public, non-secret flags for the UI. */
import { connection } from "next/server";
import { getConfig } from "@/lib/config";
import { getStore } from "@/lib/storage";

export async function GET() {
  await connection(); // read env at request time, not build time
  const cfg = getConfig();
  return Response.json({
    demo: cfg.provider === "demo",
    provider: cfg.provider,
    serverTts: cfg.tts.provider !== "none",
    storage: getStore().kind,
  });
}
