"use client";
import { motion, useReducedMotion } from "framer-motion";
import { RichText } from "@/components/Tex";
import type { DiagramElement } from "@/lib/schema/lesson";
import { Heading, MathList, Reveal, revealCount, type TemplateProps } from "./shared";

const COLORS: Record<NonNullable<DiagramElement["color"]>, string> = {
  accent: "#fcd34d",
  teal: "#5eead4",
  white: "#f5f5f4",
  muted: "#a8a29e",
  rose: "#fda4af",
};
const colorOf = (e: DiagramElement, fallback: string) => (e.color ? COLORS[e.color] : fallback);

/** One shape. Lines "draw" on (pathLength), shapes fade/scale in. */
function Shape({ e, show, reduce }: { e: DiagramElement; show: boolean; reduce: boolean }) {
  const t = { duration: reduce ? 0 : 0.7, ease: "easeInOut" as const };
  const draw = { initial: false as const, animate: show ? { pathLength: 1, opacity: 1 } : { pathLength: 0, opacity: 0 }, transition: t };
  const pop = { initial: false as const, animate: show ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.85 }, transition: t };
  const labelProps = {
    fill: "#f5f5f4",
    fontSize: 4.4,
    fontFamily: "var(--font-geist-sans), system-ui, sans-serif",
    textAnchor: "middle" as const,
    style: { paintOrder: "stroke" as const, stroke: "#0b0e14", strokeWidth: 0.8 },
  };
  const label = (x: number, y: number, text?: string) =>
    text ? (
      <motion.text x={x} y={y} {...labelProps} initial={false} animate={{ opacity: show ? 1 : 0 }} transition={{ delay: show && !reduce ? 0.4 : 0 }}>
        {text}
      </motion.text>
    ) : null;

  switch (e.kind) {
    case "circle": {
      const c = colorOf(e, COLORS.teal);
      return (
        <g>
          <motion.circle
            cx={e.x}
            cy={e.y}
            r={e.r}
            fill={e.filled ? c : "none"}
            fillOpacity={e.filled ? 0.85 : 0}
            stroke={c}
            strokeWidth={0.7}
            style={{ transformOrigin: `${e.x}px ${e.y}px` }}
            {...pop}
          />
          {label(e.x, e.filled ? e.y + 1.1 : e.y - e.r - 1.5, e.label)}
        </g>
      );
    }
    case "arc": {
      const c = colorOf(e, COLORS.muted);
      return (
        <g>
          <motion.circle cx={e.x} cy={e.y} r={e.r} fill="none" stroke={c} strokeWidth={0.4} strokeDasharray={e.dashed ? "1.5 1.2" : undefined} {...draw} />
          {label(e.x, e.y - e.r - 1.5, e.label)}
        </g>
      );
    }
    case "rect": {
      const c = colorOf(e, COLORS.white);
      return (
        <g>
          <motion.rect
            x={e.x}
            y={e.y}
            width={e.w}
            height={e.h}
            rx={0.8}
            fill="none"
            stroke={c}
            strokeWidth={0.7}
            style={{ transformOrigin: `${e.x + e.w / 2}px ${e.y + e.h / 2}px` }}
            {...pop}
          />
          {label(e.x + e.w / 2, e.y + e.h / 2 + 1.1, e.label)}
        </g>
      );
    }
    case "line":
    case "arrow": {
      const c = colorOf(e, e.kind === "arrow" ? COLORS.accent : COLORS.muted);
      const [x1, y1] = e.from;
      const [x2, y2] = e.to;
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      // Put the label beside the line, offset perpendicular to it.
      const len = Math.hypot(x2 - x1, y2 - y1) || 1;
      const ox = (-(y2 - y1) / len) * 3.6;
      const oy = ((x2 - x1) / len) * 3.6;
      const ang = Math.atan2(y2 - y1, x2 - x1);
      const head = 3;
      const p1 = [x2 - head * Math.cos(ang - 0.45), y2 - head * Math.sin(ang - 0.45)];
      const p2 = [x2 - head * Math.cos(ang + 0.45), y2 - head * Math.sin(ang + 0.45)];
      return (
        <g>
          <motion.path
            d={`M ${x1} ${y1} L ${x2} ${y2}`}
            stroke={c}
            strokeWidth={e.kind === "arrow" ? 1 : 0.6}
            strokeDasharray={"dashed" in e && e.dashed ? "1.5 1.2" : undefined}
            fill="none"
            {...draw}
          />
          {e.kind === "arrow" && (
            <motion.path
              d={`M ${p1[0]} ${p1[1]} L ${x2} ${y2} L ${p2[0]} ${p2[1]} Z`}
              fill={c}
              initial={false}
              animate={{ opacity: show ? 1 : 0 }}
              transition={{ delay: show && !reduce ? 0.55 : 0 }}
            />
          )}
          {label(mx + ox, my + oy + 1, e.label)}
        </g>
      );
    }
    case "text":
      return (
        <motion.text x={e.x} y={e.y} {...labelProps} fill={colorOf(e, COLORS.white)} initial={false} animate={{ opacity: show ? 1 : 0 }} transition={t}>
          {e.text}
        </motion.text>
      );
  }
}

export function DiagramScene({ scene, progress }: TemplateProps<"diagram">) {
  const reduce = !!useReducedMotion();
  const { heading, elements, caption } = scene.onScreen;
  const shown = revealCount(elements.length, progress);
  const desc = elements
    .map((e) => ("label" in e && e.label) || ("text" in e && e.text) || "")
    .filter(Boolean)
    .join(", ");
  return (
    <div className="flex h-full flex-col items-center gap-2">
      <Heading>
        <RichText text={heading} />
      </Heading>
      <svg viewBox="0 0 100 60" className="min-h-0 w-full max-w-4xl flex-1" role="img" aria-label={`Diagram: ${heading}. ${desc}`}>
        {elements.map((e, i) => (
          <Shape key={i} e={e} show={i < shown} reduce={reduce} />
        ))}
      </svg>
      {caption && (
        <Reveal show={shown >= elements.length} className="text-center text-amber-200">
          <RichText text={caption} />
        </Reveal>
      )}
      <MathList scene={scene} show={shown >= elements.length} />
    </div>
  );
}
