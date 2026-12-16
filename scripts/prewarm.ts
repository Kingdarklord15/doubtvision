/**
 * npm run prewarm — generate and cache lessons for the doubts in data/prewarm.json
 * (or a file passed with --file). Uses the same clarify → lesson pipeline as the
 * app, so cache keys match what students will hit. Only fully checked lessons are
 * served from the cache, as always; the report shows which ones made it.
 *
 * Needs Supabase (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY) to be useful: with the
 * in-memory store the cache disappears when this script exits.
 */
import { readFileSync } from "node:fs";
import { getConfig } from "@/lib/config";
import { getLlm, isDemoMode } from "@/lib/llm";
import { isServableLesson } from "@/lib/pipeline/cache";
import { runClarify, topicKeyFor } from "@/lib/pipeline/clarify";
import { generateLesson } from "@/lib/pipeline/lesson";
import { lessonKey } from "@/lib/cache-key";
import { LevelSchema, type Level } from "@/lib/schema/lesson";
import { getStore } from "@/lib/storage";
import { ttsEnabled, warmSceneAudio } from "@/lib/tts";

type Entry = string | { doubt: string; level?: Level; meaning?: string };

async function main() {
  const i = process.argv.indexOf("--file");
  const file = i >= 0 ? process.argv[i + 1] : "data/prewarm.json";
  const cfg = getConfig();
  const json = JSON.parse(readFileSync(file, "utf8")) as { level?: Level; language?: string; doubts: Entry[] };
  const defLevel = LevelSchema.parse(json.level ?? "class12");
  const language = json.language ?? "en";
  const store = getStore();
  const llm = getLlm();
  const demo = isDemoMode();
  if (store.kind === "memory") console.warn("⚠ No Supabase configured: lessons are cached in memory and lost when this script exits.");
  if (demo) console.warn("⚠ Demo mode (no API key): prewarming demo lessons only.");

  const rows: string[] = [];
  for (const e of json.doubts) {
    const item = typeof e === "string" ? { doubt: e } : e;
    const level = LevelSchema.parse(item.level ?? defLevel);
    const t0 = performance.now();
    try {
      let meaning: string;
      let topicKey: string;
      const { result, source } = await runClarify({ doubt: item.doubt, history: [], level, language }, { llm, maxTokens: cfg.maxTokens.clarify, store, demo });
      if (result.status === "ambiguous" && !item.meaning) {
        rows.push(`| ${item.doubt} | ${level} | skipped: ambiguous (${result.options.join(" / ")}); add a "meaning" | |`);
        continue;
      }
      if (item.meaning) {
        meaning = item.meaning;
        topicKey = topicKeyFor({ canonicalTopic: result.canonicalTopic, mostLikely: item.meaning }); // = a chip choice on the home page
      } else {
        meaning = result.mostLikely;
        topicKey = topicKeyFor(result);
      }
      const tts: Promise<void>[] = [];
      let cached = false;
      await generateLesson(
        { doubt: item.doubt, meaning, topicKey, level, language },
        {
          llm,
          store,
          demo,
          maxTokens: cfg.maxTokens,
          onSceneReady: ttsEnabled() ? (s, idx) => void tts.push(warmSceneAudio(s.narration, language, idx)) : undefined,
        },
        (ev) => {
          if (ev.type === "done") cached = ev.cached;
          if (ev.type === "error") throw new Error(ev.message);
        },
      );
      await Promise.all(tts);
      const lesson = await store.getLesson(lessonKey(topicKey, level, language));
      const ok = isServableLesson(lesson, demo);
      const bad = lesson?.scenes.filter((s) => s.verification.badge === "unverified").length ?? 0;
      rows.push(
        `| ${item.doubt} | ${level} | ${cached ? "already cached" : ok ? "✓ cached (fully checked)" : `not served from cache: ${bad} ⚠ unverified scene(s)`} | ${Math.round(performance.now() - t0)} ms (clarify: ${source}) |`,
      );
    } catch (err) {
      rows.push(`| ${item.doubt} | ${level} | ✗ ${(err as Error).message.slice(0, 80)} | |`);
    }
  }
  console.log("\n| Doubt | Level | Result | Time |\n|---|---|---|---|");
  for (const r of rows) console.log(r);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
