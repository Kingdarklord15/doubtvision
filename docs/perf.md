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
get real numbers, and paste them here.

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
