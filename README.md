# DoubtVision

A student types a maths or physics doubt and gets a **short, narrated, animated explanation** with **machine-checked math**, plus a tutor chatbot for follow-up questions. Built for Indian students: Class 10, Class 12 / JEE-NEET, and college.

**Accuracy beats flashiness.** No equation is shown as "✓ verified" unless a symbolic/numeric checker actually confirmed it, and the LaTeX the student sees has been matched against what was checked.

![Lesson player](docs/lesson.png)

## How it works

```
clarify → plan → script (JSON scenes) → math + numeric + units + graph checks
        → reviewer agent → repair failing scenes (max 2) → play → chat tutor → report a mistake
```

| Step | Where | What it does |
|---|---|---|
| Clarify | `app/api/clarify` · `lib/prompts/clarify.ts` | Classifies the doubt as clear or ambiguous. Asks **at most once** (2–4 chips + "Something else" + level picker). Uses earlier doubts in the session as context. Skip picks the most likely meaning and states it. |
| Script | `app/api/lesson` · `lib/prompts/lesson.ts` · `lib/pipeline/stream-parser.ts` | LLM returns strict JSON (5–8 scenes, 60–120 s), **streamed**: each scene is validated with **Zod** the moment it is written. Scene 1 is checked and reviewed alone so playback starts within seconds; scenes 2–3 and the rest follow in two more review batches. If streaming fails, it falls back to a full generation with one Zod retry. |
| Checkers | `lib/checkers/*` | **Symbolic** (math.js simplify / derivative), **numeric spot check** (3 random points), **units** (dimensional analysis for physics), **graph** (plotted fn = equation shown), and **display↔check matching** (a small LaTeX reader). |
| Reviewer | `lib/prompts/reviewer.ts` · `lib/pipeline/verify.ts` | A **separate, stronger** model acting as a strict teacher. It flags wrong definitions, skipped steps, confusing analogies and level mismatch. |
| Repair | `lib/prompts/repair.ts` | Sends the specific errors back to fix **that scene only** (max 2 attempts). If it still fails, the scene plays with a **⚠ unverified** label and the reasons. |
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
npm test          # 37 tests: checkers, LaTeX reader, units, Zod retry, repair loop, caching, seed doubts
npm run typecheck
```

## Environment variables

See [`.env.example`](.env.example). Key ones:

| Variable | Purpose |
|---|---|
| `LLM_PROVIDER` | `openai`, `anthropic`, `google` or `demo`. Blank = first provider with a key. |
| `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` / `GOOGLE_GENERATIVE_AI_API_KEY` | LLM key (server-side only, never sent to the browser). |
| `DRAFT_MODEL`, `REVIEW_MODEL`, `CHAT_MODEL` | Cheaper model for drafting, stronger model for the reviewer. Defaults are set per provider. |
| `MAX_TOKENS_*` | Output-token caps per request type. |
| `RATE_LIMIT_*_PER_HOUR` | Per-IP limits. |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Persistent storage. Run `supabase/schema.sql` first. |
| `TTS_PROVIDER` | `none` (free browser voice, default), `google` (natural Gemini voice using your Gemini key), or `openai` / `elevenlabs`. |
| `GOOGLE_THINKING_LEVEL` | Gemini thinking depth; `low` (default) keeps lessons fast. |

## Deploy to Vercel

1. Push this repo to GitHub and import it at [vercel.com/new](https://vercel.com/new) (framework: Next.js).
2. Add your LLM key (and optionally Supabase) under **Project → Settings → Environment Variables**.
3. Deploy. `/api/lesson` declares `maxDuration = 120`, so lesson generation has time to run the checks.

> Use Supabase in production. The in-memory store and rate limiter are per serverless instance. For strict multi-instance rate limiting, swap `lib/ratelimit.ts` for a shared store such as Redis.

## Cost and speed

- Lessons are **cached** by a normalised key (meaning + level + language), so repeat doubts are instant and free. Only fully checked lessons are served from cache.
- The cheap model drafts and repairs; only the reviewer uses the stronger model.
- Scenes **stream** to the player as soon as each passes its checks.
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
lib/pipeline/            lesson generation + verify/repair loop
lib/storage/             Supabase or in-memory
lib/export/mp4.ts        interface stub for a future Manim "Download MP4" worker (not built)
supabase/schema.sql      tables for lessons, chat history, reports
tests/                   vitest suites
```

## Roadmap

- Hindi / Hinglish: prompts already take a `language` (`lib/prompts/shared.ts`). Add the language line and a UI option.
- "Download MP4" via Manim on a Python worker (`lib/export/mp4.ts` holds the interface).
- More subjects. Topics our templates can't draw (e.g. biology diagrams) are explained with text and simple shapes, with a note saying so.
