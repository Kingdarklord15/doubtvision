"use client";
import dynamic from "next/dynamic";
import { memo } from "react";
import { StepBadge } from "@/components/Badges";
import { ReportButton } from "@/components/ReportButton";
import { Tex } from "@/components/Tex";
import type { ChatMathRow } from "@/lib/client/chat-math";
import type { VerifiedScene } from "@/lib/schema/lesson";
import { MiniScene } from "./MiniScene";

export const loadMarkdown = () => import("./Markdown");
const Markdown = dynamic(loadMarkdown, { loading: () => <p>…</p> });

export interface Msg {
  id: string;
  role: "user" | "assistant";
  content: string;
  streaming?: boolean;
  /** Equations in the reply with their check results. */
  math?: ChatMathRow[];
  checking?: boolean;
  mini?: VerifiedScene;
  error?: string;
}

/** One chat bubble. memo: while a reply streams in, the older messages are not drawn again. */
export const Message = memo(function Message({ m, lessonId, sceneIndex }: { m: Msg; lessonId: string; sceneIndex: number }) {
  if (m.role === "user") {
    return (
      <p className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-xl rounded-br-sm bg-pen px-3 py-2 text-white">{m.content}</p>
    );
  }
  return (
    <div>
      {m.content ? <Markdown text={m.content} /> : m.streaming && <p className="animate-pulse text-ink-soft">Thinking…</p>}
      {m.mini && <MiniScene scene={m.mini} />}
      {m.error && <p className="mt-1 text-bad">{m.error}</p>}
      {m.checking && <p className="mt-1 text-sm text-ink-soft">Checking the equations…</p>}
      {m.math && m.math.length > 0 && (
        <ul className="mt-2 space-y-1.5 border-l-2 border-rule pl-3" aria-label="Equation checks">
          {m.math.map((row, i) => (
            <li key={i} className="flex items-center justify-between gap-2">
              <span className="min-w-0 overflow-x-auto">
                <Tex math={row.display} />
              </span>
              <StepBadge result={row.result} />
            </li>
          ))}
        </ul>
      )}
      {!m.streaming && (m.content || m.mini) && (
        <ReportButton
          lessonId={lessonId}
          kind="chat"
          messageId={m.id}
          context={{ answer: m.content.slice(0, 2000), sceneIndex }}
          className="mt-1 inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink hover:underline"
        />
      )}
    </div>
  );
});
