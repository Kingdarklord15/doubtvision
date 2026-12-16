"use client";
import { useRef, useState } from "react";
import { extractChecks, matchResults, visibleText, type ChatMathRow } from "@/lib/client/chat-math";
import { getSessionId } from "@/lib/client/history";
import { QUICK_ACTIONS } from "@/lib/client/quick-actions";
import type { Lesson, VerifiedScene } from "@/lib/schema/lesson";
import { lessonSummary, sceneSummary } from "@/lib/summary";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  /** The reply is still being written. */
  streaming?: boolean;
  /** The reply is complete and its equations are being checked. */
  checking?: boolean;
  /** Equations in the reply, with their check results. */
  math?: ChatMathRow[];
  /** A small scene drawn for "Show again". */
  mini?: VerifiedScene;
  error?: string;
}

export type LessonSoFar = Omit<Lesson, "scenes"> & { scenes: (VerifiedScene | undefined)[] };

const newId = () => Math.random().toString(36).slice(2, 10);

const postJson = (url: string, body: object, signal?: AbortSignal) =>
  fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });

/** Everything the tutor chat can do. ChatPanel only draws what this returns. */
export function useTutor(lesson: LessonSoFar, sceneIndex: number) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [canStop, setCanStop] = useState(false);
  const request = useRef<AbortController | null>(null);

  const scene = lesson.scenes[sceneIndex];
  const summary = () => lessonSummary({ ...lesson, scenes: lesson.scenes.filter((s) => !!s) });

  /** Changes one message, for example to add more words to a reply. */
  function update(id: string, change: Partial<ChatMessage>) {
    setMessages((all) => all.map((m) => (m.id === id ? { ...m, ...change } : m)));
  }

  /** Adds the student's message and an empty reply. Returns the reply's id. */
  function addPair(question: string, reply: string) {
    const id = newId();
    setMessages((all) => [
      ...all,
      { id: newId(), role: "user", content: question },
      { id, role: "assistant", content: reply, streaming: true },
    ]);
    return id;
  }

  /** Sends a question and shows the answer word by word. */
  async function send(text: string) {
    const question = text.trim();
    if (!question || busy) return;

    const history = messages.filter((m) => !m.mini).map(({ role, content }) => ({ role, content }));
    const replyId = addPair(question, "");
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setCanStop(true);

    let raw = "";
    try {
      const response = await postJson(
        "/api/chat",
        {
          lessonId: lesson.id,
          sessionId: getSessionId(),
          lessonSummary: summary(),
          sceneIndex,
          sceneText: scene ? sceneSummary(scene, sceneIndex) : undefined,
          level: lesson.level,
          language: lesson.language,
          messages: [...history, { role: "user", content: question }].slice(-10),
        },
        controller.signal,
      );
      if (!response.ok || !response.body) {
        const problem = await response.json().catch(() => ({}));
        throw new Error(problem.error ?? "The tutor couldn't answer right now. Please try again.");
      }

      // Words can arrive faster than the screen refreshes, so draw at most once per frame.
      let frame = 0;
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        raw += decoder.decode(value, { stream: true });
        frame ||= requestAnimationFrame(() => {
          frame = 0;
          update(replyId, { content: visibleText(raw) });
        });
      }
      cancelAnimationFrame(frame);

      const answer = visibleText(raw);
      update(replyId, { content: answer, streaming: false, checking: true });
      update(replyId, { math: await checkEquations(answer, raw), checking: false });
    } catch (e) {
      const stopped = (e as Error).name === "AbortError";
      update(replyId, {
        content: visibleText(raw),
        streaming: false,
        checking: false,
        error: stopped ? undefined : (e as Error).message,
      });
    } finally {
      setBusy(false);
      setCanStop(false);
    }
  }

  /** The tutor hides a list of its equations in the reply. The server checks them. */
  async function checkEquations(answer: string, raw: string): Promise<ChatMathRow[]> {
    const items = extractChecks(raw);
    if (!items.length) return matchResults(answer, [], []);
    const response = await postJson("/api/verify", {
      items,
      subject: lesson.subject,
      units: lesson.units,
    });
    const { results = [] } = response.ok ? await response.json() : {};
    return matchResults(answer, items, results);
  }

  /** Draws the current scene again in a different way, inside the chat. */
  async function showAgain() {
    if (busy || !scene) return;
    setBusy(true);
    const replyId = addPair(
      `Show scene ${sceneIndex + 1} again, visually.`,
      "Drawing it again and checking the equations…",
    );
    try {
      const response = await postJson("/api/mini-scene", {
        level: lesson.level,
        subject: lesson.subject,
        units: lesson.units,
        lessonTitle: lesson.title,
        lessonSummary: summary(),
        scene,
        request: QUICK_ACTIONS.showAgain,
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error ?? "The drawing didn't work. Please try again.");
      update(replyId, {
        content: "Here it is again, step by step:",
        streaming: false,
        mini: result.scene,
      });
    } catch (e) {
      update(replyId, { content: "", streaming: false, error: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const stop = () => request.current?.abort();

  return { messages, busy, canStop, send, showAgain, stop };
}
