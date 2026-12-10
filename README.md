# DoubtVision

A student types a maths or physics doubt and gets a **short, narrated, animated explanation** with **machine-checked math**, plus a tutor chatbot for follow-up questions. Built for Indian students: Class 10, Class 12 / JEE-NEET, and college.

**Accuracy beats flashiness.** No equation is shown as "✓ verified" unless a symbolic/numeric checker actually confirmed it, and the LaTeX the student sees has been matched against what was checked.

![Lesson player](docs/lesson.png)

## How it works

```
clarify ─┬─ shortcut (math expression / known formula)  ─┐
         ├─ cache (seen before + lesson cached)          ─┼─→ lesson
         └─ clarify model ‖ speculative plan              ┘
lesson:  cache → in parallel { plan (outline) , scene 1 (title) }
               → scenes 2..N drafted in parallel (4 at a time, earlier scenes first)
               → per scene: checks → repair if broken → one-scene review → repair (max 2)
               → emitted to the player strictly in order → TTS clip per scene → chat tutor
```

| Step | Where | What it does |
|---|---|---|
| Clarify | `app/api/clarify` · `lib/pipeline/clarify.ts` · `lib/pipeline/quick-clarify.ts` · `lib/prompts/clarify.ts` | Classifies the doubt as clear or ambiguous. **No LLM call** when the doubt contains a math expression or names a known formula/law, or when the model already judged the same doubt clear (without session context) and its lesson is cached. Otherwise asks `CLARIFY_MODEL` (low effort), **at most once** (2–4 chips + "Something else" + level picker), with earlier doubts in the session as context, while a **speculative plan** starts in parallel (aborted if the doubt is ambiguous). |
| Plan | `lib/pipeline/plan.ts` · `lib/prompts/plan.ts` | A small, fast outline (Zod `LessonPlanSchema`): title, level, language, subject, units, 4–7 scene stubs `{id, template, goal, key_equations?, duration_s}`, practice question. |
| Scenes | `lib/pipeline/lesson.ts` · `lib/prompts/scene.ts` | One LLM call per scene. **Scene 1 (title) starts at once, in parallel with the plan, and is never throttled.** Scenes 2..N are written in parallel from the outline + neighbouring goals (not each other's content), through a priority limiter (`LESSON_CONCURRENCY`, default 4). Each is Zod-validated with one retry. If the plan fails, the old single-call path (one streamed lesson, reviewed in 3 batches) is used instead. |
| Checkers | `lib/checkers/*` | **Symbolic** (math.js simplify / derivative), **numeric spot check** (3 random points), **units** (dimensional analysis for physics), **graph** (plotted fn = equation shown), and **display↔check matching** (a small LaTeX reader). Run **before** the reviewer, capped at 1.5 s per scene (over-time steps show "⚠ unverified: check timed out"), memoised, and loaded lazily. |
| Reviewer | `lib/prompts/reviewer.ts` · `lib/pipeline/verify.ts` (`verifySceneSolo`) | A **separate, stronger** model acting as a strict teacher reviews **one scene at a time** with the outline as context. It flags wrong definitions, skipped steps, confusing analogies and level mismatch. A scene that fails its checks goes to repair first and is not reviewed until it passes. |
| Repair | `lib/prompts/repair.ts` | Sends the specific errors back to fix **that scene only** (max 2 attempts). If it still fails, the scene plays with a **⚠ unverified** label and the reasons. |
| Streaming | `lib/pipeline/ordered.ts` · `app/api/lesson` | Scene N is sent only when it is ready **and** scenes 1..N-1 have been sent; later scenes keep working while scene 1 plays. If the student reaches a scene that isn't ready, the player shows "Checking this step…" (no badge) and continues when it arrives. |
| Voice | `lib/tts` · `app/api/tts` · `lib/client/narration.ts` | Optional natural voice: each scene's clip is generated as soon as the scene is verified (scene 1 first) and cached by text + voice + language. If a clip isn't ready within 1.2 s, that scene uses the browser voice. |
| Caching | `lib/cache-key.ts` · `lib/pipeline/scene-cache.ts` · `lib/pipeline/cache.ts` | Whole lessons by normalised meaning + level + language (`x²`→`x^2`, `sinx`→`sin x`, filler words dropped). Single verified scenes by outline stub (re-checked before reuse). Only fully checked lessons are served from cache. |
| Player | `components/player`, `components/templates` | 9 templates (title, concept, equationSteps, graph, diagram, comparison, example, commonMistake, recap). Diagrams are labelled shapes and arrows drawn in step with the voice. Framer Motion, Mafs graphs, KaTeX. Narration-synced reveals and captions. |
| Tutor | `app/api/chat` · `components/chat` | Streams replies with KaTeX. Context = lesson summary + current scene + level + last 10 messages. Equations in replies are checked (`/api/verify`). "Show again" makes a checked mini scene. |

### Badges

- **✓ verified**: the step passed the symbolic/numeric check *and* its LaTeX matches the check.
- **units ✓**: a physics law (e.g. `v = u + at`) whose units match. Laws can't be proven by algebra, so they are never called "verified".
- **reviewed**: conceptual content checked by the reviewer agent.
- **⚠ unverified**: something failed or couldn't be checked. Shown, never hidden.

## Run locally

```bash
npm install
cp .env.example .env.local   # optional: add an API key
npm run dev                  # http://localhost:3000
```

**Zero setup:** with no API key the app runs in **demo mode**, with a banner saying so. The three seed doubts below play full lessons through the real checkers. Any other doubt plays a labelled sample lesson. With no Supabase keys, storage is in memory.

### Seed doubts and expected behaviour

| Doubt | Expected |
|---|---|
| `explain derivation` | Triggers the clarify step: *Derivatives in calculus · Deriving a formula · Derivation in grammar*. If you asked about derivatives earlier in the session, it is treated as clear. |
| `derivative of x^2 sin x` | Product-rule lesson. All equation steps **✓ verified**; the graph is verified against `y = x² sin x`. |
| `why is v = u + at` | Physics lesson. `a = (v−u)/t` gets **units ✓**, the rearrangement steps get **✓ verified**, and the units are checked (m/s on both sides). |

### Tests

```bash
npm test          # 83 tests: checkers, LaTeX reader, units, Zod retry, repair loop, caching, seed doubts,
                  # in-order streaming, check time cap, clarify shortcut, speculative plan, scene cache, TTS
npm run typecheck # run `npx next typegen` once first on a fresh clone (generates route types)
npm run bench     # timings + tokens for 8 doubts (real provider if a key is set; --mode sim / demo)
npm run prewarm   # generate + cache the lessons listed in data/prewarm.json
```

## Environment variables

See [`.env.example`](.env.example). Key ones:

| Variable | Purpose |
|---|---|
| `LLM_PROVIDER` | `openai`, `anthropic`, `google` or `demo`. Blank = first provider with a key. |
| `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` / `GOOGLE_GENERATIVE_AI_API_KEY` | LLM key (server-side only, never sent to the browser). |
| `DRAFT_MODEL`, `REVIEW_MODEL`, `CHAT_MODEL` | Cheaper model for planning/drafting/repair, stronger model for the reviewer. Defaults are set per provider. |
| `CLARIFY_MODEL` | Cheapest/fastest model for the clarify classifier (default: the draft model). |
| `MAX_TOKENS_*` | Output-token caps per request type (`CLARIFY`, `PLAN`, `SCENE`, `REPAIR`, `REVIEW`, `CHAT`; `LESSON` for the fallback path). |
| `LESSON_CONCURRENCY` | Max parallel LLM calls per lesson (default 4; scene 1 is never throttled). |
| `CHECK_TIME_LIMIT_MS` | Time cap for one scene's math checks (default 1500). |
| `RATE_LIMIT_*_PER_HOUR` | Per-IP limits. |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Persistent storage. Run `supabase/schema.sql` first (includes the optional `doubt_aliases` and `scene_cache` tables). |
| `TTS_PROVIDER` | `none` (free browser voice, default), `google` (natural Gemini voice using your Gemini key), or `openai` / `elevenlabs`. Clips are pre-generated and cached (Supabase Storage bucket `tts-audio` if it exists, else memory). `TTS_CONCURRENCY` (default 2). |
| `GOOGLE_THINKING_LEVEL` | Gemini thinking depth; `low` (default) keeps lessons fast. |

## Deploy to Vercel

1. Push this repo to GitHub and import it at [vercel.com/new](https://vercel.com/new) (framework: Next.js).
2. Add your LLM key (and optionally Supabase) under **Project → Settings → Environment Variables**.
3. Deploy. `/api/lesson` declares `maxDuration = 120`, so lesson generation has time to run the checks.
4. Functions run in **Mumbai (`bom1`)** (`vercel.json`). Put your Supabase project in Mumbai (`ap-south-1`) too, so storage calls don't cross regions.

> Use Supabase in production. The in-memory store and rate limiter are per serverless instance. For strict multi-instance rate limiting, swap `lib/ratelimit.ts` for a shared store such as Redis.

## Cost and speed

Measured with `npm run bench`; details, method and caveats in [`docs/perf.md`](docs/perf.md).
The numbers there come from a **simulated** provider (canned lessons with model-like latency),
because the benchmark was run without an API key. Run `npm run bench` with your key for real numbers.

- **Time to first scene** (simulated, median of 8 doubts): 3.7 s → **2.3 s**. Clear doubts skip
  the clarify model, and scene 1 is written in parallel with the plan and verified on its own.
- **Whole lesson** (simulated): 7.7 s → **6.3 s** (5.3 s with `LESSON_CONCURRENCY=8`).
- **Repeat doubts** are served from cache with **no LLM call at all** (not even clarify):
  whole lessons, single verified scenes, and natural-voice clips are all cached. Only fully
  checked lessons are served from cache. `npm run prewarm` fills the cache ahead of time.
- **Prompt caching**: every system prompt is static and comes first; Anthropic gets
  `cache_control`, OpenAI and Gemini cache the prefix automatically.
- **Trade-off:** a brand-new lesson makes more, smaller LLM calls (plan + one per scene + one
  review per scene), so in simulation it uses ~4× the input tokens and costs ~60–80% more than
  before, even with prompt caching. The cheap model drafts and repairs; only the reviewer uses
  the stronger model.
- Animations render in the browser, so there is no video rendering cost.

## Project structure

```
app/                     pages + API routes (clarify, lesson, chat, verify, mini-scene, report, tts, config)
components/templates/    one React component per scene template
components/player/       lesson player (voice sync, controls, captions, scene list)
components/chat/         tutor panel + mini scene
lib/schema/              Zod schemas (lesson, clarify, review) + stream events
lib/prompts/             every LLM prompt, one commented file each
lib/llm/                 provider-agnostic client (Vercel AI SDK) + demo provider
lib/checkers/            symbolic, numeric, units, graph, LaTeX reader
lib/pipeline/            clarify, plan, per-scene verify/repair, ordered streaming, caches, timing
lib/tts/                 server text-to-speech with an audio cache
lib/storage/             Supabase or in-memory
lib/export/mp4.ts        interface stub for a future Manim "Download MP4" worker (not built)
supabase/schema.sql      tables for lessons, chat history, reports
tests/                   vitest suites
scripts/                 bench.ts (npm run bench), prewarm.ts (npm run prewarm)
data/prewarm.json        doubts to pre-generate
docs/perf.md             performance measurements
```

## Roadmap

- Hindi / Hinglish: prompts already take a `language` (`lib/prompts/shared.ts`). Add the language line and a UI option.
- "Download MP4" via Manim on a Python worker (`lib/export/mp4.ts` holds the interface).
- More subjects. Topics our templates can't draw (e.g. biology diagrams) are explained with text and simple shapes, with a note saying so.
