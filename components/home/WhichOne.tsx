"use client";
import { useEffect, useRef, useState } from "react";

/** Shown when a doubt can mean two or more things. The student picks one, or types their own. */
export function WhichOne({
  options,
  onPick,
}: {
  options: string[];
  onPick(meaning: string): void;
}) {
  const [other, setOther] = useState("");
  const title = useRef<HTMLHeadingElement>(null);

  // Take keyboard and screen-reader users to the question.
  useEffect(() => title.current?.focus(), []);

  function pickOther() {
    if (other.trim()) onPick(other.trim());
  }

  return (
    <section aria-labelledby="which-one" className="scene-in mt-8 border-t-2 border-chalk/20 pt-6">
      <h2
        id="which-one"
        ref={title}
        tabIndex={-1}
        className="chalk-soft font-hand text-3xl outline-none"
      >
        Which one did you mean?
      </h2>

      <div className="mt-4 flex flex-wrap gap-2">
        {options.map((option) => (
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
          className="min-w-0 flex-1 border-b-2 border-chalk/40 bg-transparent py-2 text-lg outline-none placeholder:text-chalk/55 focus:border-chalk-yellow"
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
