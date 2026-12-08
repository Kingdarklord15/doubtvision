"use client";
import "katex/dist/katex.min.css";
import { useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkMath from "remark-math";
import { StepBadge } from "@/components/Badges";
import { ReportButton } from "@/components/ReportButton";
import { Tex } from "@/components/Tex";
import { extractChecks, matchResults, visibleText, type ChatMathRow } from "@/lib/client/chat-math";
import { getSessionId } from "@/lib/client/history";
import { QUICK_ACTIONS } from "@/lib/prompts/chat";
import type { Lesson, VerifiedScene } from "@/lib/schema/lesson";
import { lessonSummary, sceneSummary } from "@/lib/summary";
import { MiniScene } from "./MiniScene";

interface Msg {
  id: string;
  role: "user" | "assistant";
  content: string;
  streaming?: boolean;
  math?: ChatMathRow[];
  checking?: boolean;
  mini?: VerifiedScene;
  error?: string;
}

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
  onClose?: () => void;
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
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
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
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          raw += dec.decode(value, { stream: true });
          patch(bot.id, { content: visibleText(raw) });
        }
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
        if ((e as Error).name !== "AbortError") {
          patch(bot.id, { streaming: false, checking: false, error: (e as Error).message, content: visibleText(raw) });
        }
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
    const bot: Msg = { id: uid(), role: "assistant", content: "Making a short visual and checking its math…", streaming: true };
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
    <aside aria-label="Tutor chat" className="flex h-full min-h-0 flex-col rounded-2xl border border-white/10 bg-[#10141c]">
      <header className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <div>
          <h2 className="font-semibold text-white">Ask the tutor</h2>
          <p className="text-xs text-white/50">About scene {sceneIndex + 1} · answers stay on this lesson</p>
        </div>
        {onClose && (
          <button type="button" onClick={onClose} className="rounded-md px-2 py-1 text-white/70 hover:bg-white/10" aria-label="Close chat">
            ✕
          </button>
        )}
      </header>

      <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3" aria-live="polite">
        {messages.length === 0 && (
          <p className="text-sm text-white/50">
            Stuck on a step? Ask anything about this lesson, or tap a quick action below.
          </p>
        )}
        {messages.map((m) => (
          <div key={m.id} className={m.role === "user" ? "flex justify-end" : ""}>
            <div
              className={
                m.role === "user"
                  ? "max-w-[85%] rounded-2xl rounded-br-sm bg-amber-300/15 px-3 py-2 text-sm text-amber-50"
                  : "w-full text-sm text-white/90"
              }
            >
              {m.role === "assistant" ? (
                <>
                  <div className="prose-chat">
                    <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>
                      {m.content || (m.streaming ? "…" : "")}
                    </ReactMarkdown>
                  </div>
                  {m.mini && <MiniScene scene={m.mini} />}
                  {m.error && <p className="mt-1 text-rose-300">{m.error}</p>}
                  {m.checking && <p className="mt-1 text-xs text-white/50">Checking math…</p>}
                  {m.math && m.math.length > 0 && (
                    <div className="mt-2 rounded-lg border border-white/10 p-2">
                      <div className="mb-1 text-[11px] uppercase tracking-wider text-white/40">Math check</div>
                      <ul className="space-y-1">
                        {m.math.map((r, i) => (
                          <li key={i} className="flex items-center justify-between gap-2">
                            <span className="min-w-0 overflow-x-auto">
                              <Tex math={r.display} />
                            </span>
                            <StepBadge result={r.result} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {!m.streaming && (m.content || m.mini) && (
                    <div className="mt-1">
                      <ReportButton lessonId={lesson.id} kind="chat" messageId={m.id} context={{ answer: m.content.slice(0, 2000), sceneIndex }} compact />
                    </div>
                  )}
                </>
              ) : (
                m.content
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="border-t border-white/10 p-3">
        <div className="mb-2 flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <button
              key={c.label}
              type="button"
              onClick={c.run}
              disabled={busy}
              className="rounded-full border border-white/15 px-3 py-1 text-xs text-white/80 hover:border-amber-300 hover:text-amber-100 disabled:opacity-40"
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
            className="min-h-10 flex-1 resize-none rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-sm text-white outline-none focus:border-amber-300"
          />
          {busy && abortRef.current ? (
            <button type="button" onClick={() => abortRef.current?.abort()} className="h-10 rounded-xl bg-white/10 px-3 text-sm text-white">
              Stop
            </button>
          ) : (
            <button type="submit" disabled={busy || !input.trim()} className="h-10 rounded-xl bg-amber-300 px-4 text-sm font-semibold text-black disabled:opacity-40">
              Send
            </button>
          )}
        </form>
      </div>
    </aside>
  );
}
