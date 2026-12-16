"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { addSessionDoubt, getSessionDoubts } from "@/lib/client/history";
import { markJustAsked } from "@/lib/client/just-asked";
import { OUT_OF_SCOPE } from "@/lib/errors";
import type { ClarifyResult, Level } from "@/lib/schema/lesson";

/**
 * What happens after "Explain it" is pressed:
 *   1. The server tells us what the doubt means.
 *   2. Clear doubt       → open the lesson page.
 *      Two meanings      → `question` is set, and the page asks which one.
 *      Not maths/science → `error` is set.
 */
export function useAskDoubt(level: Level) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [question, setQuestion] = useState<(ClarifyResult & { doubt: string }) | null>(null);

  // Download the lesson page while the student is still typing, so it opens at once.
  useEffect(() => router.prefetch("/lesson/new"), [router]);

  function openLesson(doubt: string, topic: string, meaning: string) {
    addSessionDoubt(doubt);
    markJustAsked();
    const address = new URLSearchParams({
      d: doubt,
      m: meaning,
      k: `${topic} :: ${meaning}`,
      l: level,
    });
    router.push(`/lesson/new?${address}`);
  }

  async function ask(text: string) {
    const doubt = text.trim();
    if (doubt.length < 2 || busy) return;
    setBusy(true);
    setError("");
    setQuestion(null);
    try {
      const response = await fetch("/api/clarify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ doubt, history: getSessionDoubts() }),
      });
      const answer = await response.json();
      if (!response.ok)
        throw new Error(answer.error ?? "That didn't go through. Please try again.");

      const result = answer as ClarifyResult;
      if (result.subject === "other") setError(OUT_OF_SCOPE);
      else if (result.status === "ambiguous") setQuestion({ ...result, doubt });
      else openLesson(doubt, result.canonicalTopic, result.mostLikely);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function pickMeaning(meaning: string) {
    if (question) openLesson(question.doubt, question.canonicalTopic, meaning);
  }

  return { ask, busy, error, question, pickMeaning };
}
