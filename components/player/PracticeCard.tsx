"use client";
import { useState } from "react";
import { RichText } from "@/components/Tex";

export function PracticeCard({ question, answer }: { question: string; answer: string }) {
  const [open, setOpen] = useState(false);
  return (
    <section aria-label="Practice question" className="rounded-xl border-2 border-pen/40 bg-sheet p-4">
      <h2 className="font-bold">Your turn</h2>
      <p className="mt-1 text-lg">
        <RichText text={question} />
      </p>
      {open ? (
        <p className="mt-2 text-lg font-semibold text-ok">
          <RichText text={answer} />
        </p>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-3 rounded-lg bg-pen px-4 py-2 font-semibold text-white hover:bg-pen/90"
        >
          Show the answer
        </button>
      )}
    </section>
  );
}
