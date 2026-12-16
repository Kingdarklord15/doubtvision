"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { addSessionDoubt, clearHistory, getHistory, getSessionDoubts, type HistoryItem } from "@/lib/client/history";
import { markJustAsked } from "@/lib/client/just-asked";
import { LEVELS, levelLabel } from "@/lib/client/levels";
import { OUT_OF_SCOPE } from "@/lib/errors";
import type { ClarifyResult, Level } from "@/lib/schema/lesson";

const EXAMPLES = [
  { subject: "Maths", doubts: ["derivative of x^2 sin x", "integration by parts", "explain derivation"] },
  { subject: "Physics", doubts: ["why is v = u + at", "Newton's second law", "why is the sky blue"] },
  { subject: "Chemistry", doubts: ["balance H2 + O2 → H2O", "why is an ionic bond strong", "what is a mole"] },
  { subject: "Science", doubts: ["how does photosynthesis work", "why do we have seasons", "how do vaccines work"] },
];

/** Symbols that are hard to find on a phone or laptop keyboard. */
const SYMBOLS = ["²", "³", "√", "π", "θ", "∫", "Δ", "±", "°", "→"];

export default function Home() {
  const router = useRouter();
  const [doubt, setDoubt] = useState("");
  const [level, setLevel] = useState<Level>("class12");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [clarify, setClarify] = useState<(ClarifyResult & { doubt: string }) | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    // Browser storage is only readable after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHistory(getHistory());
    try {
      const saved = localStorage.getItem("dv:level");
      const known = LEVELS.find((l) => l.value === saved);
      if (known) setLevel(known.value);
    } catch {}
  }, []);

  // Download the lesson page while the student is still typing, so it opens at once.
  useEffect(() => router.prefetch("/lesson/new"), [router]);

  function chooseLevel(l: Level) {
    setLevel(l);
    try {
      localStorage.setItem("dv:level", l);
    } catch {}
  }

  /** Types a symbol where the cursor is. */
  function insert(symbol: string) {
    const box = input.current;
    if (!box) return;
    box.focus();
    box.setRangeText(symbol, box.selectionStart, box.selectionEnd, "end");
    setDoubt(box.value);
  }

  function openLesson(d: string, meaning: string, topicKey: string) {
    addSessionDoubt(d);
    markJustAsked();
    router.push(`/lesson/new?${new URLSearchParams({ d, m: meaning, k: topicKey, l: level })}`);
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
        body: JSON.stringify({ doubt: d, history: getSessionDoubts() }),
      });
      const answer = await res.json();
      if (!res.ok) throw new Error(answer.error ?? "That didn't go through. Please try again.");
      const result = answer as ClarifyResult;
      if (result.subject === "other") setError(OUT_OF_SCOPE);
      else if (result.status === "ambiguous") setClarify({ ...result, doubt: d });
      else openLesson(d, result.mostLikely, `${result.canonicalTopic} :: ${result.mostLikely}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-3 pb-16 pt-2 sm:px-6 sm:pt-6">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(doubt);
          }}
          className="overflow-hidden rounded-xl border-[6px] border-frame bg-frame shadow-md"
        >
          <div className="board rounded-md p-5 sm:p-10">
            <h1 className="text-balance text-3xl font-bold tracking-tight sm:text-5xl">
              <label htmlFor="doubt">What are you stuck on?</label>
            </h1>
            <p className="mt-3 max-w-[60ch] text-lg text-chalk-soft">
              Ask anything in maths, physics, chemistry or science. You get a short animated lesson, with its equations checked.
            </p>

            <textarea
              id="doubt"
              ref={input}
              value={doubt}
              onChange={(e) => setDoubt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submit(doubt);
                }
              }}
              rows={2}
              maxLength={300}
              placeholder="why is v = u + at?"
              className="mt-6 block w-full resize-none border-b-2 border-chalk/40 bg-transparent pb-2 text-2xl leading-snug caret-chalk-yellow outline-none placeholder:text-chalk/45 focus:border-chalk-yellow sm:text-3xl"
            />
            <p role="alert" className="mt-3 text-lg text-bad empty:hidden">
              {error}
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
              <LevelPicker value={level} onChange={chooseLevel} />
              <button
                type="submit"
                disabled={busy || doubt.trim().length < 2}
                className="min-w-40 rounded-lg bg-chalk-yellow px-6 py-3 text-lg font-bold text-ink hover:brightness-105 disabled:bg-chalk/15 disabled:text-chalk-soft max-sm:w-full"
              >
                {busy ? "Reading your doubt…" : "Explain it"}
              </button>
            </div>

            {clarify && (
              <Clarify
                key={clarify.doubt}
                result={clarify}
                onPick={(meaning) => openLesson(clarify.doubt, meaning, `${clarify.canonicalTopic} :: ${meaning}`)}
              />
            )}
          </div>

          {/* The ledge under the board. */}
          <div className="flex gap-1.5 overflow-x-auto px-2 pb-1 pt-2" role="group" aria-label="Add a symbol">
            {SYMBOLS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => insert(s)}
                aria-label={`Add ${s}`}
                className="h-10 min-w-11 rounded-md bg-sheet text-xl shadow-sm hover:bg-white active:translate-y-px"
              >
                {s}
              </button>
            ))}
          </div>
        </form>

        <div className={`mt-10 grid gap-x-12 gap-y-10 ${history.length ? "lg:grid-cols-[3fr_2fr]" : ""}`}>
          <section>
            <h2 className="text-xl font-bold">Try one of these</h2>
            <dl className="mt-3 divide-y divide-rule border-y border-rule">
              {EXAMPLES.map(({ subject, doubts }) => (
                <div key={subject} className="gap-4 py-2.5 sm:flex">
                  <dt className="w-24 shrink-0 py-1 font-bold">{subject}</dt>
                  <dd className="flex flex-wrap gap-x-5">
                    {doubts.map((d) => (
                      <button
                        key={d}
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setDoubt(d);
                          submit(d);
                        }}
                        className="py-1 text-left text-pen underline decoration-pen/35 underline-offset-4 hover:decoration-pen disabled:opacity-50"
                      >
                        {d}
                      </button>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          {history.length > 0 && (
            <section>
              <div className="flex items-baseline justify-between">
                <h2 className="text-xl font-bold">Your past lessons</h2>
                <button
                  type="button"
                  onClick={() => {
                    clearHistory();
                    setHistory([]);
                  }}
                  className="text-sm text-ink-soft hover:underline"
                >
                  Clear all
                </button>
              </div>
              <ul className="mt-3 max-h-80 divide-y divide-rule overflow-y-auto border-y border-rule">
                {history.map((h) => (
                  <li key={h.id}>
                    <Link href={`/lesson/${h.id}`} prefetch={false} className="block py-2.5 hover:bg-pen/5">
                      <span className="block truncate font-semibold">{h.title}</span>
                      <span className="block truncate text-sm text-ink-soft">
                        {levelLabel(h.level)}: {h.doubt}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </main>
    </>
  );
}

function LevelPicker({ value, onChange }: { value: Level; onChange(l: Level): void }) {
  return (
    <fieldset className="flex rounded-lg border-2 border-chalk/30 p-0.5 max-sm:w-full">
      <legend className="sr-only">Your level</legend>
      {LEVELS.map((l) => (
        <label key={l.value} className="cursor-pointer text-center max-sm:flex-auto">
          <input type="radio" name="level" checked={value === l.value} onChange={() => onChange(l.value)} className="peer sr-only" />
          <span className="block whitespace-nowrap rounded-md px-2 py-2 font-semibold sm:px-3 text-chalk-soft peer-checked:bg-chalk peer-checked:text-ink peer-focus-visible:outline-3 peer-focus-visible:outline-chalk-yellow">
            {l.label}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** Asked at most once, when a doubt can mean two different things. */
function Clarify({ result, onPick }: { result: ClarifyResult; onPick(meaning: string): void }) {
  const [other, setOther] = useState("");
  const pickOther = () => other.trim() && onPick(other.trim());
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []); // take keyboard and screen-reader users to the question
  return (
    <section aria-labelledby="clarify-title" className="scene-in mt-8 border-t-2 border-chalk/20 pt-6">
      <h2 id="clarify-title" tabIndex={-1} ref={title} className="text-2xl font-bold outline-none">
        Which one did you mean?
      </h2>
      <div className="mt-4 flex flex-wrap gap-2">
        {result.options.map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => onPick(option)}
            className="rounded-lg border-2 border-chalk-yellow px-4 py-2 text-left text-lg hover:bg-chalk-yellow hover:text-ink"
          >
            {option}
          </button>
        ))}
      </div>
      <div className="mt-4 flex max-w-md gap-2">
        <input
          aria-label="Something else"
          value={other}
          onChange={(e) => setOther(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault(); // this box sits inside the main form
            pickOther();
          }}
          maxLength={150}
          placeholder="Something else…"
          className="min-w-0 flex-1 border-b-2 border-chalk/40 bg-transparent py-2 text-lg outline-none placeholder:text-chalk/45 focus:border-chalk-yellow"
        />
        <button
          type="button"
          onClick={pickOther}
          disabled={!other.trim()}
          className="rounded-lg px-4 font-semibold hover:bg-chalk/10 disabled:opacity-45"
        >
          Explain this
        </button>
      </div>
    </section>
  );
}
