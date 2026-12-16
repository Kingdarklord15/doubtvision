"use client";
import dynamic from "next/dynamic";
import { memo } from "react";
import { StepBadge } from "@/components/Badges";
import { ReportButton } from "@/components/ReportButton";
import { Tex } from "@/components/Tex";
import type { ChatMessage } from "@/lib/client/use-tutor";
import { MiniScene } from "./MiniScene";

export const loadMarkdown = () => import("./Markdown");
const Markdown = dynamic(loadMarkdown, { loading: () => <p>…</p> });

interface MessageProps {
  message: ChatMessage;
  lessonId: string;
  sceneIndex: number;
}

/** One chat message. memo: while a reply streams in, the older messages are not drawn again. */
export const Message = memo(function Message({ message, lessonId, sceneIndex }: MessageProps) {
  const { id, role, content, streaming, checking, math = [], mini, error } = message;

  if (role === "user") {
    return (
      <p className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap rounded-xl rounded-br-sm bg-pen px-3.5 py-2 text-white">
        {content}
      </p>
    );
  }

  return (
    <div>
      {content && <Markdown text={content} />}
      {!content && streaming && <p className="animate-pulse text-ink-soft">Thinking…</p>}
      {mini && <MiniScene scene={mini} />}
      {error && <p className="mt-1 text-bad">{error}</p>}
      {checking && <p className="mt-1 text-sm text-ink-soft">Checking the equations…</p>}

      {math.length > 0 && (
        <ul className="mt-2 space-y-1.5 border-l-2 border-rule pl-3" aria-label="Equation checks">
          {math.map((row, i) => (
            <li key={i} className="flex items-center justify-between gap-2">
              <span className="min-w-0 overflow-x-auto">
                <Tex math={row.display} />
              </span>
              <StepBadge result={row.result} />
            </li>
          ))}
        </ul>
      )}

      {!streaming && (content || mini) && (
        <ReportButton
          lessonId={lessonId}
          kind="chat"
          messageId={id}
          context={{ answer: content.slice(0, 2000), sceneIndex }}
          className="mt-1 inline-flex items-center gap-1 text-sm text-ink-soft hover:text-ink hover:underline"
        />
      )}
    </div>
  );
});
