"use client";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkMath from "remark-math";
import { Tex } from "@/components/Tex";

const PLUGINS = [remarkMath];

/** remark-math marks formulas as <code class="math-inline"> or "math-display"; we draw those with KaTeX. */
const COMPONENTS: Components = {
  code({ className = "", children }) {
    const display = className.includes("math-display");
    if (!display && !className.includes("math-inline"))
      return <code className="rounded bg-ink/10 px-1">{children}</code>;
    return <Tex math={String(children)} display={display} />;
  },
  pre: ({ children }) => <div className="overflow-x-auto">{children}</div>,
};

/** A tutor reply. Loaded only when the student opens a chat, to keep the lesson page light. */
export default function Markdown({ text }: { text: string }) {
  return (
    <div className="prose-chat">
      <ReactMarkdown remarkPlugins={PLUGINS} components={COMPONENTS}>
        {text}
      </ReactMarkdown>
    </div>
  );
}
