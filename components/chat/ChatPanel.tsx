"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icon";
import { extractChecks, matchResults, visibleText, type ChatMathRow } from "@/lib/client/chat-math";
import { getSessionId } from "@/lib/client/history";
import { QUICK_ACTIONS } from "@/lib/client/quick-actions";
import type { Lesson, VerifiedScene } from "@/lib/schema/lesson";
import { lessonSummary, sceneSummary } from "@/lib/summary";
import { loadMarkdown, Message, type Msg } from "./Message";

const uid = () => Math.random().toString(36).slice(2, 10);

export interface AskRequest {
  sceneIndex: number;
  nonce: number;
}

export function ChatPanel({
  lesson,
  sceneIndex,
  ask,
  onClose,
}: {
  lesson: Lesson & { scenes: (VerifiedScene | undefined)[] };
  sceneIndex: number;
  ask: AskRequest | null;
  /** Phones show the chat as a sheet that can be closed. */
  onClose(): void;
}) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const scene = lesson.scenes[sceneIndex];
  const ready = lesson.scenes.filter(Boolean) as VerifiedScene[];
  const summary = () => lessonSummary({ ...lesson, scenes: ready });

  // "Ask about this step" prefills the box with that scene's context.
  useEffect(() => {
    if (!ask) return;
    const s = lesson.scenes[ask.sceneIndex];
    const heading = s && "heading" in s.onScreen ? s.onScreen.heading.replace(/\$/g, "") : "";
    // Prefill responds to an external "Ask about this step" click.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInput(`About scene ${ask.sceneIndex + 1}${heading ? ` (${heading})` : ""}: `);
    setTimeout(() => inputRef.current?.focus(), 50);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask?.nonce]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages]);

  const patch = (id: string, p: Partial<Msg>) => setMessages((ms) => ms.map((m) => (m.id === id ? { ...m, ...p } : m)));

  const send = useCallback(
    async (text: string) => {
      const q = text.trim();
      if (!q || busy) return;
      setInput("");
      setBusy(true);
      const user: Msg = { id: uid(), role: "user", content: q };
      const bot: Msg = { id: uid(), role: "assistant", content: "", streaming: true };
      const history = [...messages, user].filter((m) => !m.mini).map((m) => ({ role: m.role, content: m.content }));
      setMessages((ms) => [...ms, user, bot]);

      const ctrl = new AbortController();
      abortRef.current = ctrl;
      let raw = "";
      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: ctrl.signal,
          body: JSON.stringify({
            lessonId: lesson.id,
            sessionId: getSessionId(),
            lessonSummary: summary(),
            sceneIndex,
            sceneText: scene ? sceneSummary(scene, sceneIndex) : undefined,
            level: lesson.level,
            language: lesson.language,
            messages: history.slice(-10),
          }),
        });
        if (!res.ok || !res.body) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.error ?? "The tutor couldn't answer right now.");
        }
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        // Words can arrive faster than the screen refreshes, so draw at most once per frame.
        let frame = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          raw += dec.decode(value, { stream: true });
          frame ||= requestAnimationFrame(() => {
            frame = 0;
            patch(bot.id, { content: visibleText(raw) });
          });
        }
        cancelAnimationFrame(frame);
        const shown = visibleText(raw);
        patch(bot.id, { content: shown, streaming: false, checking: true });

        // Check the equations in the reply.
        const items = extractChecks(raw);
        let results: ChatMathRow[] = [];
        if (items.length) {
          const vr = await fetch("/api/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ items, subject: lesson.subject, units: lesson.units }),
          });
          const j = vr.ok ? await vr.json() : { results: [] };
          results = matchResults(shown, items, j.results ?? []);
        } else {
          results = matchResults(shown, [], []);
        }
        patch(bot.id, { math: results, checking: false });
      } catch (e) {
        const stopped = (e as Error).name === "AbortError";
        patch(bot.id, { streaming: false, checking: false, error: stopped ? undefined : (e as Error).message, content: visibleText(raw) });
      } finally {
        setBusy(false);
        abortRef.current = null;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [busy, messages, lesson, sceneIndex, scene],
  );

  async function showAgain() {
    if (busy || !scene) return;
    setBusy(true);
    const user: Msg = { id: uid(), role: "user", content: `Show scene ${sceneIndex + 1} again, visually.` };
    const bot: Msg = { id: uid(), role: "assistant", content: "Drawing it again and checking the equations…", streaming: true };
    setMessages((ms) => [...ms, user, bot]);
    try {
      const res = await fetch("/api/mini-scene", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          level: lesson.level,
          subject: lesson.subject,
          units: lesson.units,
          lessonTitle: lesson.title,
          lessonSummary: summary(),
          scene,
          request: QUICK_ACTIONS.showAgain,
        }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Couldn't make the visual.");
      patch(bot.id, { content: "Here it is again, step by step:", streaming: false, mini: j.scene });
    } catch (e) {
      patch(bot.id, { content: "", streaming: false, error: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const chips: { label: string; run(): void }[] = [
    { label: "Explain simpler", run: () => send(QUICK_ACTIONS.simpler) },
    { label: "Give an example", run: () => send(QUICK_ACTIONS.example) },
    { label: "Practice question", run: () => send(QUICK_ACTIONS.practice) },
    { label: "Show again", run: showAgain },
  ];

  return (
    <aside
      aria-label="Tutor chat"
      className="flex h-full min-h-0 flex-col border border-rule bg-sheet max-lg:rounded-t-2xl max-lg:shadow-2xl lg:rounded-xl"
    >
      <header className="flex items-center justify-between border-b border-rule px-4 py-3">
        <h2 className="text-lg font-bold">Ask the tutor</h2>
        <button
          type="button"
          onClick={onClose}
          className="-mr-2 grid h-10 w-10 place-items-center rounded-lg hover:bg-ink/5 lg:hidden"
          aria-label="Close chat"
        >
          <Icon name="close" />
        </button>
      </header>

      <div ref={listRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-3" aria-live="polite">
        {messages.length === 0 && (
          <p className="text-ink-soft">
            Ask about any step, or any other maths or science question. The tutor can see which scene you are on.
          </p>
        )}
        {messages.map((m) => (
          <Message key={m.id} m={m} lessonId={lesson.id} sceneIndex={sceneIndex} />
        ))}
      </div>

      <div className="border-t border-rule p-3">
        <div className="mb-2 flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <button
              key={c.label}
              type="button"
              onClick={c.run}
              disabled={busy}
              className="rounded-lg border border-pen/40 px-2.5 py-1.5 text-sm font-semibold text-pen hover:bg-pen hover:text-white disabled:opacity-40"
            >
              {c.label}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
          className="flex items-end gap-2"
        >
          <label htmlFor="chat-input" className="sr-only">
            Your question
          </label>
          <textarea
            id="chat-input"
            ref={inputRef}
            value={input}
            onFocus={loadMarkdown} // get the reply renderer ready while the student types
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(input);
              }
            }}
            rows={2}
            maxLength={1000}
            placeholder="Type your question…"
            className="min-w-0 flex-1 resize-none rounded-lg border border-ink/30 bg-white px-3 py-2 placeholder:text-ink-soft"
          />
          {busy && abortRef.current ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="h-11 rounded-lg bg-ink/10 px-4 font-semibold hover:bg-ink/15"
            >
              Stop
            </button>
          ) : (
            <button
              type="submit"
              disabled={busy || !input.trim()}
              className="h-11 rounded-lg bg-pen px-4 font-semibold text-white hover:bg-pen/90 disabled:bg-ink/10 disabled:text-ink-soft"
            >
              Send
            </button>
          )}
        </form>
      </div>
    </aside>
  );
}
