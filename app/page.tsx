"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { DemoBanner } from "@/components/DemoBanner";
import { addSessionDoubt, clearHistory, getHistory, getSessionDoubts, type HistoryItem } from "@/lib/client/history";
import { LEVELS, levelLabel } from "@/lib/client/levels";
import type { ClarifyResult, Level } from "@/lib/schema/lesson";

const EXAMPLES = [
  "derivative of x^2 sin x",
  "why is v = u + at",
  "explain derivation",
  "what is projectile motion",
  "integration by parts",
  "Newton's second law",
];

export default function Home() {
  const router = useRouter();
  const [doubt, setDoubt] = useState("");
  const [level, setLevel] = useState<Level>("class12");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [clarify, setClarify] = useState<(ClarifyResult & { doubt: string }) | null>(null);
  const [other, setOther] = useState("");
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    // Browser storage is only readable after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHistory(getHistory());
    try {
      const saved = localStorage.getItem("dv:level") as Level | null;
      if (saved && LEVELS.some((l) => l.value === saved)) setLevel(saved);
    } catch {}
  }, []);

  function chooseLevel(l: Level) {
    setLevel(l);
    try {
      localStorage.setItem("dv:level", l);
    } catch {}
  }

  function start(d: string, meaning: string, topicKey: string) {
    addSessionDoubt(d);
    const p = new URLSearchParams({ d, m: meaning, k: topicKey, l: level });
    router.push(`/lesson/new?${p.toString()}`);
  }

  async function submit(text: string) {
    const d = text.trim();
    if (d.length < 2 || busy) return;
    setBusy(true);
    setError("");
    setClarify(null);
    try {
      const res = await fetch("/api/clarify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ doubt: d, history: getSessionDoubts(), level, language: "en" }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Couldn't understand that doubt. Try again?");
      const r = j as ClarifyResult;
      if (r.status === "ambiguous") {
        setClarify({ ...r, doubt: d });
      } else {
        start(d, r.mostLikely, `${r.canonicalTopic} :: ${r.mostLikely}`);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DemoBanner />
      <main id="main" className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-10 sm:py-16">
        <header className="mb-8 text-center">
          <h1 className="text-4xl font-bold tracking-tight text-white sm:text-5xl">
            Doubt<span className="text-amber-300">Vision</span>
          </h1>
          <p className="mt-3 text-white/70">Type your maths or physics doubt. Get a short animated explanation, with every step checked.</p>
        </header>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(doubt);
          }}
          className="rounded-2xl border border-white/10 bg-white/[0.03] p-4"
        >
          <label htmlFor="doubt" className="mb-2 block text-sm font-medium text-white/80">
            Your doubt
          </label>
          <textarea
            id="doubt"
            ref={inputRef}
            value={doubt}
            onChange={(e) => setDoubt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submit(doubt);
              }
            }}
            rows={3}
            maxLength={300}
            placeholder="e.g. why is v = u + at?"
            className="w-full resize-none rounded-xl border border-white/15 bg-black/40 p-3 text-lg text-white outline-none placeholder:text-white/30 focus:border-amber-300"
          />

          <fieldset className="mt-3">
            <legend className="mb-1 text-sm text-white/60">Level</legend>
            <LevelPicker value={level} onChange={chooseLevel} />
          </fieldset>

          <div className="mt-4 flex items-center justify-between gap-3">
            <p className="text-sm text-rose-300" role="alert">
              {error}
            </p>
            <button
              type="submit"
              disabled={busy || doubt.trim().length < 2}
              className="rounded-xl bg-amber-300 px-5 py-2.5 font-semibold text-black hover:bg-amber-200 disabled:opacity-40"
            >
              {busy ? "Understanding your doubt…" : "Explain it ▶"}
            </button>
          </div>
        </form>

        {clarify && (
          <section aria-label="Which one did you mean?" className="mt-4 rounded-2xl border border-amber-300/40 bg-amber-300/5 p-4">
            <h2 className="mb-1 font-semibold text-amber-100">Which one did you mean?</h2>
            <p className="mb-3 text-sm text-white/60">&ldquo;{clarify.doubt}&rdquo; can mean a few things.</p>
            <div className="flex flex-wrap gap-2">
              {clarify.options.map((o) => (
                <button
                  key={o}
                  type="button"
                  onClick={() => start(clarify.doubt, o, `${clarify.canonicalTopic} :: ${o}`)}
                  className="rounded-full border border-amber-300/50 px-4 py-2 text-sm text-amber-50 hover:bg-amber-300 hover:text-black"
                >
                  {o}
                </button>
              ))}
            </div>
            <form
              className="mt-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (other.trim()) start(clarify.doubt, other.trim(), other.trim());
              }}
            >
              <label htmlFor="other" className="sr-only">
                Something else
              </label>
              <input
                id="other"
                value={other}
                onChange={(e) => setOther(e.target.value)}
                maxLength={150}
                placeholder="Something else…"
                className="flex-1 rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-sm text-white outline-none focus:border-amber-300"
              />
              <button type="submit" disabled={!other.trim()} className="rounded-lg bg-white/10 px-3 text-sm text-white disabled:opacity-40">
                Go
              </button>
            </form>
            <div className="mt-3">
              <p className="mb-1 text-sm text-white/60">Level</p>
              <LevelPicker value={level} onChange={chooseLevel} />
            </div>
            <button
              type="button"
              onClick={() => start(clarify.doubt, clarify.mostLikely, `${clarify.canonicalTopic} :: ${clarify.mostLikely}`)}
              className="mt-3 text-sm text-white/60 underline hover:text-white"
            >
              Skip: just explain &ldquo;{clarify.mostLikely}&rdquo;
            </button>
          </section>
        )}

        <section aria-label="Example doubts" className="mt-6">
          <h2 className="mb-2 text-sm text-white/50">Try one</h2>
          <div className="flex flex-wrap gap-2">
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => {
                  setDoubt(ex);
                  submit(ex);
                }}
                disabled={busy}
                className="rounded-full border border-white/15 px-3 py-1.5 text-sm text-white/80 hover:border-amber-300 hover:text-amber-100 disabled:opacity-40"
              >
                {ex}
              </button>
            ))}
          </div>
        </section>

        {history.length > 0 && (
          <section aria-label="Your past lessons" className="mt-10">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm text-white/50">Your past lessons</h2>
              <button
                type="button"
                onClick={() => {
                  clearHistory();
                  setHistory([]);
                }}
                className="text-xs text-white/40 hover:text-white/80"
              >
                Clear
              </button>
            </div>
            <ul className="divide-y divide-white/5 rounded-xl border border-white/10">
              {history.map((h) => (
                <li key={h.id}>
                  <Link href={`/lesson/${h.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-white/5">
                    <span className="min-w-0">
                      <span className="block truncate text-white">{h.title}</span>
                      <span className="block truncate text-xs text-white/40">{h.doubt}</span>
                    </span>
                    <span className="shrink-0 text-xs text-white/50">{levelLabel(h.level)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </>
  );
}

function LevelPicker({ value, onChange }: { value: Level; onChange(l: Level): void }) {
  return (
    <div role="radiogroup" className="flex flex-wrap gap-2">
      {LEVELS.map((l) => (
        <button
          key={l.value}
          type="button"
          role="radio"
          aria-checked={value === l.value}
          onClick={() => onChange(l.value)}
          className={`rounded-full px-3 py-1.5 text-sm ${value === l.value ? "bg-white text-black" : "bg-white/10 text-white/80 hover:bg-white/15"}`}
        >
          {l.label}
        </button>
      ))}
    </div>
  );
}
