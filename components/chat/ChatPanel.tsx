"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { QUICK_ACTIONS } from "@/lib/client/quick-actions";
import { useTutor, type LessonSoFar } from "@/lib/client/use-tutor";
import { loadMarkdown, Message } from "./Message";

/** Set when the student presses "Ask about this step". `nonce` changes on every press. */
export interface AskRequest {
  sceneIndex: number;
  nonce: number;
}

interface ChatPanelProps {
  lesson: LessonSoFar;
  sceneIndex: number;
  ask: AskRequest | null;
  /** Phones show the chat as a sheet that can be closed. */
  onClose(): void;
}

export function ChatPanel({ lesson, sceneIndex, ask, onClose }: ChatPanelProps) {
  const { messages, busy, canStop, send, showAgain, stop } = useTutor(lesson, sceneIndex);
  const [question, setQuestion] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLDivElement>(null);

  // "Ask about this step" starts the question for the student.
  useEffect(() => {
    if (!ask) return;
    const heading = lesson.scenes[ask.sceneIndex]?.onScreen.heading.replace(/\$/g, "");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setQuestion(`About scene ${ask.sceneIndex + 1}${heading ? ` (${heading})` : ""}: `);
    setTimeout(() => input.current?.focus(), 50);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask?.nonce]);

  // Keep the newest message in view.
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages]);

  function sendQuestion() {
    send(question);
    setQuestion("");
  }

  const quickActions = [
    { label: "Explain simpler", run: () => send(QUICK_ACTIONS.simpler) },
    { label: "Give an example", run: () => send(QUICK_ACTIONS.example) },
    { label: "Practice question", run: () => send(QUICK_ACTIONS.practice) },
    { label: "Show again", run: showAgain },
  ];

  return (
    <aside
      aria-label="Tutor chat"
      className="flex h-full min-h-0 flex-col border border-rule bg-sheet max-lg:rounded-t-2xl max-lg:shadow-2xl lg:rounded-xl lg:shadow-sm"
    >
      <header className="flex items-center justify-between border-b border-rule px-4 py-3">
        <h2 className="text-xl font-bold">Ask the tutor</h2>
        <Button look="plain" onClick={onClose} aria-label="Close chat" className="-mr-3 lg:hidden">
          <Icon name="close" />
        </Button>
      </header>

      <div
        ref={list}
        className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4"
        aria-live="polite"
      >
        {messages.length === 0 && (
          <p className="leading-relaxed text-ink-soft">
            Ask about any step, or any other maths or science question. The tutor can see which
            scene you are on.
          </p>
        )}
        {messages.map((message) => (
          <Message
            key={message.id}
            message={message}
            lessonId={lesson.id}
            sceneIndex={sceneIndex}
          />
        ))}
      </div>

      <div className="border-t border-rule p-3">
        <div className="mb-2.5 flex flex-wrap gap-1.5">
          {quickActions.map((action) => (
            <Button
              key={action.label}
              look="outline"
              size="small"
              onClick={action.run}
              disabled={busy}
            >
              {action.label}
            </Button>
          ))}
        </div>

        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy) sendQuestion();
          }}
        >
          <textarea
            id="chat-input"
            aria-label="Your question"
            ref={input}
            value={question}
            onFocus={loadMarkdown} // get the reply renderer ready while the student types
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (!busy) sendQuestion();
              }
            }}
            rows={2}
            maxLength={1000}
            placeholder="Type your question…"
            className="min-w-0 flex-1 resize-none rounded-lg border border-ink/30 bg-white px-3 py-2 placeholder:text-ink-soft"
          />
          {canStop ? (
            <Button look="plain" onClick={stop}>
              Stop
            </Button>
          ) : (
            <Button type="submit" disabled={busy || !question.trim()}>
              Send
            </Button>
          )}
        </form>
      </div>
    </aside>
  );
}
