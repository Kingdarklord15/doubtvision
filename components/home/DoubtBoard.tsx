"use client";
import { useRef, type ReactNode } from "react";
import { Button } from "@/components/Button";
import type { Level } from "@/lib/schema/lesson";
import { ChalkSketch } from "./ChalkSketch";
import { LevelPicker } from "./LevelPicker";

/** Symbols that are hard to find on a phone or laptop keyboard. */
const SYMBOLS = ["²", "³", "√", "π", "θ", "∫", "Δ", "±", "°", "→"];

interface DoubtBoardProps {
  doubt: string;
  onDoubt(text: string): void;
  level: Level;
  onLevel(level: Level): void;
  busy: boolean;
  error: string;
  onAsk(): void;
  /** Extra content at the bottom of the board ("Which one did you mean?"). */
  children?: ReactNode;
}

/** The big board on the home page, where the student writes a doubt. */
export function DoubtBoard({
  doubt,
  onDoubt,
  level,
  onLevel,
  busy,
  error,
  onAsk,
  children,
}: DoubtBoardProps) {
  const input = useRef<HTMLTextAreaElement>(null);

  /** Types a symbol where the cursor is. */
  function insert(symbol: string) {
    const box = input.current;
    if (!box) return;
    box.focus();
    box.setRangeText(symbol, box.selectionStart, box.selectionEnd, "end");
    onDoubt(box.value);
  }

  function wipe() {
    onDoubt("");
    input.current?.focus();
  }

  return (
    <form
      className="frame"
      onSubmit={(e) => {
        e.preventDefault();
        onAsk();
      }}
    >
      <div className="board rounded-md p-5 sm:p-8 lg:p-10">
        <div className="grid items-center gap-x-10 lg:grid-cols-[1fr_23rem]">
          <ChalkSketch className="mx-auto w-full max-sm:h-40 sm:h-56 lg:order-last lg:h-auto" />

          <div>
            <h1 className="chalk text-balance font-hand text-[2.6rem] leading-[1.1] sm:text-6xl lg:text-7xl">
              <label htmlFor="doubt">What are you stuck on?</label>
            </h1>
            <p className="mt-4 max-w-[46ch] text-lg leading-relaxed text-chalk-soft sm:text-xl">
              Ask any maths, physics, chemistry or science doubt. Watch it explained on the board,
              step by checked step.
            </p>
            <textarea
              id="doubt"
              ref={input}
              value={doubt}
              onChange={(e) => onDoubt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  onAsk();
                }
              }}
              rows={2}
              maxLength={300}
              placeholder="why is v = u + at?"
              className="mt-5 block w-full resize-none border-b-2 border-chalk/40 bg-transparent pb-2 text-2xl leading-snug caret-chalk-yellow outline-none placeholder:text-chalk/55 focus:border-chalk-yellow sm:text-3xl"
            />
          </div>
        </div>

        <p role="alert" className="mt-3 text-lg text-bad empty:hidden">
          {error}
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
          <LevelPicker value={level} onChange={onLevel} />
          <Button
            type="submit"
            look="chalk"
            size="big"
            disabled={busy || doubt.trim().length < 2}
            className="min-w-48 max-sm:w-full"
          >
            {busy ? "Reading your doubt…" : "Explain it"}
          </Button>
        </div>

        {children}
      </div>

      {/* The ledge: symbol keys, and a duster that wipes the board. */}
      <div className="flex items-center gap-1.5 overflow-x-auto px-1 pb-0.5 pt-2.5">
        <div className="flex gap-1.5" role="group" aria-label="Add a symbol">
          {SYMBOLS.map((symbol) => (
            <button
              key={symbol}
              type="button"
              onClick={() => insert(symbol)}
              aria-label={`Add ${symbol}`}
              className="h-11 min-w-11 rounded-md bg-sheet text-xl shadow-sm hover:bg-white active:translate-y-px"
            >
              {symbol}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={wipe}
          className="duster ml-auto h-11 shrink-0 rounded-md px-5 pb-3 font-semibold text-white"
        >
          Wipe
        </button>
      </div>
    </form>
  );
}
