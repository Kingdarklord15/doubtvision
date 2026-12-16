# Performance notes

How long a student waits, and what a lesson costs. Numbers come from `npm run bench`
(`scripts/bench.ts`), which runs clarify + lesson generation for 8 doubts (the 3 README
seed doubts + 5 typical ones), first on an empty cache and then again on a warm cache.

**TTFS** (time to first scene) = start of clarify → scene 1 is emitted to the player, i.e.
scene 1 has been drafted, passed its deterministic checks **and** been reviewed (or been
labelled ⚠ unverified). The browser adds network time and voice start-up on top.

## Bench modes, and what the numbers mean

| Mode | What it measures | Trust it for |
|---|---|---|
| `real` | Your provider and models from `.env.local` | Real TTFS, real token counts, real cost |
| `sim` | Canned demo lessons, but each call waits like a model: 700 ms to first token + 120 tok/s (reviewer: 900 ms + 80 tok/s) | Comparing pipeline *shapes* (sequential vs parallel). Not absolute numbers: canned lessons are shorter than real ones and there is no rate limiting or queueing. |
| `demo` | The offline demo provider (fixed ~250 ms per call) | Smoke test only |

Token counts in `sim`/`demo` are estimates (characters ÷ 4). Cost uses an **assumed** price of
$0.25 per 1M input tokens and $2 per 1M output tokens (override with `BENCH_PRICE_IN`,
`BENCH_PRICE_OUT`, `BENCH_PRICE_CACHED`); check your provider's current prices.

**Not yet measured:** `real` mode. This repo was benchmarked in a workspace without an LLM
API key, so every number below is `sim` or `demo`. Run `npm run bench` with your key set to
get real numbers, and paste them into the "Real provider" section at the end.

## Baseline (before the performance work)

Pipeline: clarify (1 LLM call) → one streamed call writes the whole lesson → scenes are
checked as they arrive and reviewed in 3 batches (scene 1, scenes 2–3, the rest) → repair.

### `sim` mode

| Doubt | Clarify | TTFS | Total | LLM calls | In tok | Out tok | Cached in | Est. cost | Scenes | TTFS (cached) |
|---|---|---|---|---|---|---|---|---|---|---|
| explain derivation | 1171 ms | 3702 ms | 8830 ms | 5 | 3578 | 784 | 0 | $0.0025 | 7 (0 ⚠) | 1169 ms |
| derivative of x^2 sin x | 977 ms | 3585 ms | 10.5 s | 5 | 3794 | 982 | 0 | $0.0029 | 8 (0 ⚠) | 978 ms |
| why is v = u + at | 960 ms | 3734 ms | 11.2 s | 5 | 3892 | 1075 | 0 | $0.0031 | 8 (0 ⚠) | 960 ms |
| what is projectile motion | 993 ms | 3683 ms | 6724 ms | 5 | 3381 | 540 | 0 | $0.0019 | 5 (0 ⚠) | 993 ms |
| integration by parts | 960 ms | 3653 ms | 6691 ms | 5 | 3373 | 536 | 0 | $0.0019 | 5 (0 ⚠) | 960 ms |
| Newton's second law | 967 ms | 3657 ms | 6692 ms | 5 | 3380 | 537 | 0 | $0.0019 | 5 (0 ⚠) | 968 ms |
| derivative of sin x from first principles | 1052 ms | 3573 ms | 8669 ms | 5 | 3607 | 770 | 0 | $0.0024 | 7 (0 ⚠) | 1052 ms |
| how to solve a quadratic equation | 1017 ms | 3707 ms | 6749 ms | 5 | 3402 | 543 | 0 | $0.0019 | 5 (0 ⚠) | 1018 ms |
| **median / mean** | | **3670 ms** | **7709 ms** | | 3551 | 721 | | $0.0023 | | **985 ms** |

Where the time goes (sim, per lesson): clarify ≈ 1.0 s · writing the whole script ≈ 4.7–9.2 s ·
3 review calls ≈ 3.0 s · deterministic checks 4–86 ms for **all** scenes together.

Two things stand out:

1. A cached lesson still costs a full clarify LLM call (~1 s) before it can start.
2. The checkers are cheap. On these lessons they take a few milliseconds per scene, and the
   first call includes math.js warm-up. Moving them to worker threads would cost more in
   start-up than it saves, so they stay on the main thread with a time cap (see below).

### `demo` mode

TTFS median 819 ms, total median 1096 ms, cached TTFS 251 ms (5 calls per lesson).

## After (all 8 steps)

Pipeline: clarify shortcut / cache / model (with a speculative plan) → in parallel
{ plan, scene 1 } → scenes 2..N drafted in parallel (4 at a time, earlier scenes first) →
each scene: checks → repair if broken → one-scene review → repair → emitted in order.

### `sim` mode

| Doubt | Clarify | TTFS | Total | LLM calls | In tok | Out tok | Cached in | Est. cost | Scenes | TTFS (cached) |
|---|---|---|---|---|---|---|---|---|---|---|
| explain derivation | 1176 ms | 3426 ms | 8979 ms | 17 | 15796 | 1005 | 7224 | $0.0043 | 7 (0 ⚠) | 1170 ms |
| derivative of x^2 sin x | <1 ms | 2267 ms | 8951 ms | 17 | 18134 | 1243 | 9632 | $0.0049 | 8 (0 ⚠) | <1 ms |
| why is v = u + at | <1 ms | 2266 ms | 9025 ms | 17 | 18038 | 1314 | 9632 | $0.0050 | 8 (0 ⚠) | <1 ms |
| what is projectile motion | <1 ms | 2282 ms | 4946 ms | 11 | 10845 | 645 | 6020 | $0.0026 | 5 (0 ⚠) | <1 ms |
| integration by parts | <1 ms | 2283 ms | 4943 ms | 11 | 10811 | 645 | 6020 | $0.0026 | 5 (0 ⚠) | <1 ms |
| Newton's second law | <1 ms | 2283 ms | 4943 ms | 11 | 10813 | 645 | 6020 | $0.0026 | 5 (0 ⚠) | <1 ms |
| derivative of sin x from first principles | <1 ms | 2216 ms | 7716 ms | 15 | 15624 | 949 | 8428 | $0.0039 | 7 (0 ⚠) | <1 ms |
| how to solve a quadratic equation | <1 ms | 2282 ms | 4942 ms | 11 | 10907 | 645 | 6020 | $0.0027 | 5 (0 ⚠) | <1 ms |
| **median / mean** | | **2282 ms** | **6335 ms** | | 13871 | 886 | | $0.0036 | | **<1 ms** |

("explain derivation" is ambiguous, so it always needs the clarify model, also on a cached
run: the student must see the chips. Cached TTFS is measured server-side; the browser adds a
network round trip.)

### Before → after (`sim`, medians / means over the 8 doubts)

| | Before | After | Change |
|---|---|---|---|
| TTFS, uncached | 3670 ms | **2282 ms** | −38% |
| Total lesson ready | 7709 ms | **6335 ms** | −18% (5298 ms, −31%, with `LESSON_CONCURRENCY=8`) |
| TTFS, cached | 985 ms (clarify LLM call) | **<1 ms** (no LLM call) | |
| LLM calls per lesson | 5 | 11–17 (1 plan + 1 per scene draft + 1 per scene review, + repairs) | more, smaller calls |
| Input tokens per lesson | 3551 | 13871 (≈ half cached) | ×3.9 |
| Output tokens per lesson | 721 | 886 | +23% (the plan) |
| Est. cost per uncached lesson | $0.0023 (≈ $0.0020 if its 1.3k-token lesson prompt is cached) | $0.0036 | **≈ +60–80%** |
| Est. cost per repeated doubt | ≈ $0.0001 (clarify call) | $0 (no LLM call) | |

### `demo` mode

TTFS median 819 → **507 ms**, total 1096 → **1007 ms**, cached 251 ms → **<1 ms**.

### By step (`sim` medians)

| After step | TTFS | Total | In tok | Est. cost | Note |
|---|---|---|---|---|---|
| 0 (baseline) | 3670 ms | 7709 ms | 3551 | $0.0023 | |
| 1 plan + parallel drafts | 3258 ms | 6859 ms | 12959 | $0.0051 | scene 1 drafted in parallel with the plan |
| 2 per-scene verify | 3258 ms | 7353 ms | 14590 | $0.0055 | reviews/repairs now share the concurrency limit (6331 ms at 8) |
| 3 faster clarify | 2282 ms | 6318 ms | 14294 | $0.0053 | 7 of 8 doubts skip the clarify model |
| 4 prompt caching | 2281 ms | 6326 ms | 13871 | $0.0036 | ≈ half the input cached in steady state |
| 5–7 TTS, caches, region | 2282 ms | 6335 ms | 13871 | $0.0036 | gains are on repeats/cold starts, not modelled by `sim` |

## What the numbers do and don't say

- **TTFS** improved because (1) clear doubts no longer wait for a clarify model call, and
  (2) scene 1 (the title scene) is written at the same time as the plan and checked +
  reviewed on its own, so it doesn't wait for the rest of the lesson.
  Doing the plan *before* scene 1, as first sketched, measured slower than the old single
  streamed call (the plan has to finish before scene 1 can start), so scene 1 does not
  depend on the plan.
- **Total time** improved less, and is set mostly by the concurrency limit and the
  provider's rate limits. Raise `LESSON_CONCURRENCY` if your provider allows it.
- **Cost per uncached lesson went up** in `sim`. Every per-scene call re-sends its
  instructions, and each scene gets its own review. Prompt caching wins part of it back.
  Only the scene-writer prompt (~1.2k tokens) is big enough to be cached (providers cache
  prefixes of ≥ ~1024 tokens), and parallel calls of the very first lesson all miss a cold
  cache. Repeated doubts are now free (no clarify call, cached lesson, cached scenes,
  cached audio). Real prices and real output lengths will move these numbers; measure with
  `npm run bench`.
- **Checker time** is small: 60–130 ms for all 8 scenes of a lesson, most of it the first
  math.js warm-up. Checks run on the main thread with a 1.5 s cap per scene
  (`CHECK_TIME_LIMIT_MS`). The cap is cooperative: the numeric/symbolic loops stop at the
  deadline and the step shows "⚠ unverified: check timed out". A single math.js call that is
  itself slow can overrun by its own duration; hard isolation would need worker threads,
  which these timings don't justify.
- **Cold start**: math.js takes ~0.5–0.7 s to load cold. Only `/api/verify` loads it at
  startup now; the lesson pipeline loads it in the background when an uncached lesson
  starts (behind the LLM calls), and cached lessons never load it.

## End-to-end check (production build, demo mode, headless Chrome)

`next build` + `next start` with `LLM_PROVIDER=demo`, driven with Playwright:

| Flow | Result |
|---|---|
| "derivative of x^2 sin x" → lesson | clarify shortcut; 8 scenes; first scene on screen 1.37 s after clicking "Explain", all 8 at 2.24 s; the steps, graph and example scenes ✓ verified, the rest reviewed; 4 "✓ verified" badges on the steps scene |
| "Derivative of x² sin(x)?" (reworded) | served from cache, scene 1 on screen in 0.13 s |
| "explain derivation" | the 3 chips + "Something else" + Skip; choosing "Derivatives in calculus" plays a 7-scene lesson |
| "why is v = u + at" | 8 scenes, "units ✓" badge shown |
| Scene not ready when reached (stream cut after scene 1) | stage shows "Checking this step…" with no badge, scene list shows "Checking…" |
| Tutor chat | replies stream; equations in replies get ✓ verified |
| Browser console | no errors |

Server log lines from that run, e.g.
`[timing] lesson … ttfs=627ms total=1373ms llm=17 … plan=1×/251ms scene.draft=8×/2122ms scene.checks=8×/133ms scene.review=8×/2115ms`.

## Real provider

_Not measured yet._ Run `npm run bench` with your API key in `.env.local` and paste the
table here.
