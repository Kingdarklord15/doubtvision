"use client";
import "katex/dist/katex.min.css";
import katex from "katex";
import { memo } from "react";
import { plainChemistry } from "@/lib/chem";

/** Renders one LaTeX expression with KaTeX. Never throws: bad LaTeX shows as red source. */
export const Tex = memo(function Tex({
  math,
  display = false,
  className,
}: {
  math: string;
  display?: boolean;
  className?: string;
}) {
  const html = katex.renderToString(plainChemistry(math), {
    displayMode: display,
    throwOnError: false,
    strict: "ignore",
    output: "htmlAndMathml",
  });
  return <span className={className} dangerouslySetInnerHTML={{ __html: html }} />;
});

/** Short text with optional inline $...$ math. */
export const RichText = memo(function RichText({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  const parts = text.split(/(\$[^$]+\$)/g).filter(Boolean);
  return (
    <span className={className}>
      {parts.map((p, i) =>
        p.startsWith("$") && p.endsWith("$") && p.length > 2 ? (
          <Tex key={i} math={p.slice(1, -1)} />
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </span>
  );
});
