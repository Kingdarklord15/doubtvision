"use client";
import { RichText } from "@/components/Tex";
import type { DiagramElement } from "@/lib/schema/lesson";
import { Heading, MathList, Reveal, revealCount, type TemplateProps } from "./shared";

const COLORS: Record<NonNullable<DiagramElement["color"]>, string> = {
  accent: "var(--color-chalk-yellow)",
  teal: "var(--color-chalk-blue)",
  white: "var(--color-chalk)",
  muted: "var(--color-chalk-soft)",
  rose: "var(--color-chalk-pink)",
};

function Label({
  x,
  y,
  show,
  color = COLORS.white,
  children,
}: {
  x: number;
  y: number;
  show: boolean;
  color?: string;
  children?: string;
}) {
  if (!children) return null;
  return (
    <text
      x={x}
      y={y}
      className="pop"
      data-show={show}
      fill={color}
      fontSize={4.2}
      fontWeight={600}
      textAnchor="middle"
      // A board-coloured outline keeps labels readable on top of lines.
      style={{ paintOrder: "stroke", stroke: "var(--color-board)", strokeWidth: 0.8 }}
    >
      {children}
    </text>
  );
}

/** One shape. Solid lines draw themselves; everything else fades in. */
function Shape({ e, show }: { e: DiagramElement; show: boolean }) {
  const color = (fallback: keyof typeof COLORS) => COLORS[e.color ?? fallback];

  switch (e.kind) {
    case "circle": {
      const c = color("teal");
      return (
        <g>
          <circle
            cx={e.x}
            cy={e.y}
            r={e.r}
            className="pop"
            data-show={show}
            fill={e.filled ? c : "none"}
            stroke={c}
            strokeWidth={0.7}
          />
          {e.filled && e.label && e.r >= 5 ? (
            // Big filled circles (atoms, balls) carry their label inside, in dark ink.
            <text
              x={e.x}
              y={e.y + 1.4}
              className="pop"
              data-show={show}
              fill="var(--color-board)"
              fontSize={4.2}
              fontWeight={700}
              textAnchor="middle"
            >
              {e.label}
            </text>
          ) : (
            <Label x={e.x} y={e.y - e.r - 1.5} show={show}>
              {e.label}
            </Label>
          )}
        </g>
      );
    }
    case "arc":
      return (
        <g>
          <circle
            cx={e.x}
            cy={e.y}
            r={e.r}
            fill="none"
            stroke={color("muted")}
            strokeWidth={0.5}
            data-show={show}
            {...(e.dashed
              ? { className: "pop", strokeDasharray: "1.5 1.2" }
              : { className: "draw", pathLength: 1 })}
          />
          <Label x={e.x} y={e.y - e.r - 1.5} show={show}>
            {e.label}
          </Label>
        </g>
      );
    case "rect":
      return (
        <g>
          <rect
            x={e.x}
            y={e.y}
            width={e.w}
            height={e.h}
            rx={0.8}
            className="pop"
            data-show={show}
            fill="none"
            stroke={color("white")}
            strokeWidth={0.7}
          />
          <Label x={e.x + e.w / 2} y={e.y + e.h / 2 + 1.4} show={show}>
            {e.label}
          </Label>
        </g>
      );
    case "line":
    case "arrow": {
      const c = color(e.kind === "arrow" ? "accent" : "muted");
      const dashed = e.kind === "line" && e.dashed;
      const [x1, y1] = e.from;
      const [x2, y2] = e.to;
      const length = Math.hypot(x2 - x1, y2 - y1) || 1;
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const corner = (turn: number) =>
        `${x2 - 3 * Math.cos(angle + turn)},${y2 - 3 * Math.sin(angle + turn)}`;
      // The label sits beside the middle of the line: above a flat one, to the side of a steep one.
      const side = x2 >= x1 ? 1 : -1;
      const labelX = (x1 + x2) / 2 + ((y2 - y1) / length) * 4 * side;
      const labelY = (y1 + y2) / 2 - ((x2 - x1) / length) * 3 * side + 0.6;
      return (
        <g>
          <line
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={c}
            strokeWidth={e.kind === "arrow" ? 1 : 0.6}
            data-show={show}
            {...(dashed
              ? { className: "pop", strokeDasharray: "1.5 1.2" }
              : { className: "draw", pathLength: 1 })}
          />
          {e.kind === "arrow" && (
            <polygon
              points={`${x2},${y2} ${corner(0.45)} ${corner(-0.45)}`}
              fill={c}
              className="pop"
              data-show={show}
              style={{ transitionDelay: show ? "0.5s" : "0s" }}
            />
          )}
          <Label x={labelX} y={labelY} show={show}>
            {e.label}
          </Label>
        </g>
      );
    }
    case "text":
      return (
        <Label x={e.x} y={e.y} show={show} color={color("white")}>
          {e.text}
        </Label>
      );
  }
}

export function DiagramScene({ scene, progress }: TemplateProps<"diagram">) {
  const { heading, elements, caption } = scene.onScreen;
  const shown = revealCount(elements.length, progress);
  const words = elements
    .map((e) => ("label" in e && e.label) || ("text" in e && e.text) || "")
    .filter(Boolean);
  return (
    <div className="flex h-full w-full flex-col items-center gap-[0.6em]">
      <Heading>
        <RichText text={heading} />
      </Heading>
      <svg
        viewBox="0 0 100 60"
        className="chalk-soft min-h-0 w-full flex-1"
        role="img"
        aria-label={`Diagram: ${heading}. ${words.join(", ")}`}
      >
        {elements.map((e, i) => (
          <Shape key={i} e={e} show={i < shown} />
        ))}
      </svg>
      {caption && (
        <Reveal show={shown >= elements.length} className="text-center text-chalk-yellow">
          <RichText text={caption} />
        </Reveal>
      )}
      <MathList scene={scene} show={shown >= elements.length} />
    </div>
  );
}
