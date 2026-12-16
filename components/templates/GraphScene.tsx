"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { StepBadge } from "@/components/Badges";
import { RichText, Tex } from "@/components/Tex";
import { sampleFunction } from "@/lib/curve";
import { Heading, type TemplateProps } from "./shared";

type Curve = (number | null)[];

/** New lessons bring their curve with them. Older saved ones work it out here, loading math.js only then. */
function useCurve(scene: TemplateProps<"graph">["scene"]): Curve | null {
  const [late, setLate] = useState<Curve | null>(null);
  const { fn, xRange } = scene.onScreen;
  useEffect(() => {
    if (scene.curve) return;
    let alive = true;
    import("mathjs").then(({ compile }) => alive && setLate(sampleFunction(compile, fn, xRange)));
    return () => {
      alive = false;
    };
  }, [scene.curve, fn, xRange]);
  return scene.curve ?? late;
}

/** The size of the graph box in pixels, so text stays readable at any size. */
function useSize() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const watcher = new ResizeObserver(([box]) =>
      setSize({ width: box.contentRect.width, height: box.contentRect.height }),
    );
    if (ref.current) watcher.observe(ref.current);
    return () => watcher.disconnect();
  }, []);
  return [ref, size] as const;
}

/** Round grid lines (1, 2, 5, 10…) between two numbers. */
function gridLines(from: number, to: number, wanted: number): number[] {
  const rough = (to - from) / wanted;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= rough) ?? rough;
  const lines: number[] = [];
  for (let v = Math.ceil(from / step) * step; v <= to + step / 1000; v += step)
    lines.push(Number(v.toPrecision(10)));
  return lines;
}

/** A y range that fits the curve, ignoring spikes such as tan x near 90°. */
function fitRange(curve: Curve): [number, number] {
  const ys = curve.filter((y): y is number => y !== null).sort((a, b) => a - b);
  if (!ys.length) return [-5, 5];
  const at = (f: number) => ys[Math.round((ys.length - 1) * f)];
  const middle = at(0.95) - at(0.05) || 1;
  const low = Math.max(ys[0], at(0.05) - middle);
  const high = Math.min(ys[ys.length - 1], at(0.95) + middle);
  const padding = (Math.max(high, 0) - Math.min(low, 0) || 2) * 0.1;
  return [Math.min(low, 0) - padding, Math.max(high, 0) + padding];
}

const round = (n: number) => String(Math.round(n * 100) / 100);

export function GraphScene({ scene }: TemplateProps<"graph">) {
  const { heading, label, xRange, yRange, points = [] } = scene.onScreen;
  const curve = useCurve(scene);
  const [box, { width, height }] = useSize();
  const [hover, setHover] = useState<number | null>(null);

  const [x0, x1] = xRange;
  const [y0, y1] = useMemo(() => yRange ?? fitRange(curve ?? []), [yRange, curve]);
  const px = (x: number) => ((x - x0) / (x1 - x0)) * width;
  const py = (y: number) => height - ((y - y0) / (y1 - y0)) * height;
  const last = (curve?.length ?? 1) - 1;
  const xAt = (i: number) => x0 + ((x1 - x0) * i) / last;

  const path = useMemo(() => {
    if (!curve || !width) return "";
    let d = "";
    let previous: number | null = null;
    curve.forEach((y, i) => {
      // Lift the pen where the curve is undefined or jumps off the board.
      const jump = y !== null && previous !== null && Math.abs(y - previous) > (y1 - y0) * 1.5;
      if (y !== null) {
        const left = (i / (curve.length - 1)) * width;
        const top = height - ((y - y0) / (y1 - y0)) * height;
        d += `${previous === null || jump ? "M" : "L"}${left.toFixed(1)} ${Math.max(-999, Math.min(height + 999, top)).toFixed(1)}`;
      }
      previous = y;
    });
    return d;
  }, [curve, width, height, y0, y1]);

  // Axes stay on the board even when 0 is out of range.
  const axisX = Math.max(0, Math.min(width, px(0)));
  const axisY = Math.max(0, Math.min(height, py(0)));
  const yAt = (x: number) => curve?.[Math.round(((x - x0) / (x1 - x0)) * last)] ?? null;
  /** Is this number on the y axis hidden behind a marked point? */
  const isCovered = (y: number) =>
    points.some((p) => {
      const pointY = yAt(p.x);
      return pointY !== null && Math.abs(px(p.x) - axisX) < 30 && Math.abs(py(pointY) - py(y)) < 14;
    });
  const hoverY = hover !== null ? curve?.[hover] : null;

  return (
    <div className="flex h-full w-full flex-col items-center gap-[0.6em]">
      <Heading>
        <RichText text={heading} />
      </Heading>
      <div
        ref={box}
        className="relative min-h-0 w-full max-w-[52em] flex-1 touch-pan-y overflow-hidden"
        onPointerMove={(e) => {
          const left = e.clientX - e.currentTarget.getBoundingClientRect().left;
          setHover(Math.max(0, Math.min(last, Math.round((left / width) * last))));
        }}
        onPointerLeave={() => setHover(null)}
      >
        {curve && width > 0 ? (
          <>
            <svg
              width={width}
              height={height}
              className="absolute inset-0 text-chalk-soft"
              role="img"
              aria-label={`Graph of ${label}`}
            >
              {gridLines(x0, x1, Math.min(10, width / 80)).map((x) => (
                <g key={x}>
                  <line
                    x1={px(x)}
                    x2={px(x)}
                    y1={0}
                    y2={height}
                    stroke="currentColor"
                    opacity={0.18}
                  />
                  {x !== 0 && px(x) > 10 && px(x) < width - 10 && (
                    <text
                      x={px(x)}
                      y={axisY}
                      dy={axisY > height - 30 ? "-0.5em" : "1.2em"}
                      fontSize="0.75em"
                      textAnchor="middle"
                      fill="currentColor"
                    >
                      {x}
                    </text>
                  )}
                </g>
              ))}
              {gridLines(y0, y1, Math.min(8, height / 50)).map((y) => (
                <g key={y}>
                  <line
                    y1={py(y)}
                    y2={py(y)}
                    x1={0}
                    x2={width}
                    stroke="currentColor"
                    opacity={0.18}
                  />
                  {y !== 0 && py(y) > 10 && py(y) < height - 6 && !isCovered(y) && (
                    <text
                      x={axisX < 40 ? axisX + 6 : axisX - 6}
                      y={py(y)}
                      dy="0.35em"
                      fontSize="0.75em"
                      textAnchor={axisX < 40 ? "start" : "end"}
                      fill="currentColor"
                    >
                      {y}
                    </text>
                  )}
                </g>
              ))}
              <path
                d={`M0 ${axisY}H${width}M${axisX} 0V${height}`}
                stroke="currentColor"
                strokeWidth={1.5}
              />
            </svg>
            <svg
              width={width}
              height={height}
              className="chalk-soft wipe absolute inset-0"
              aria-hidden
            >
              <path
                d={path}
                fill="none"
                stroke="var(--color-chalk-blue)"
                strokeWidth={3.5}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </svg>
            <svg width={width} height={height} className="after-wipe absolute inset-0" aria-hidden>
              {points.map((p, i) => {
                const y = yAt(p.x);
                if (y === null) return null;
                // Put the label on the side the curve is not heading to, so they never overlap.
                const at = Math.round(((p.x - x0) / (x1 - x0)) * last);
                const rising =
                  (curve[Math.min(last, at + 3)] ?? y) > (curve[Math.max(0, at - 3)] ?? y);
                const onLeft = px(p.x) > width * 0.7;
                return (
                  <g key={i} fill="var(--color-chalk-yellow)">
                    <circle cx={px(p.x)} cy={py(y)} r={6} />
                    <text
                      x={px(p.x) + (onLeft ? -12 : 12)}
                      y={py(y)}
                      dy={rising === onLeft ? "-0.7em" : "1.4em"}
                      fontSize="0.85em"
                      fontWeight={600}
                      textAnchor={onLeft ? "end" : "start"}
                    >
                      {p.label}
                    </text>
                  </g>
                );
              })}
              {hover !== null && typeof hoverY === "number" && (
                <circle cx={px(xAt(hover))} cy={py(hoverY)} r={5} fill="var(--color-chalk)" />
              )}
            </svg>
            {hover !== null && typeof hoverY === "number" && (
              <p className="pointer-events-none absolute right-2 top-2 rounded-md bg-board/90 px-2 py-1 text-sm tabular-nums">
                x = {round(xAt(hover))}, y ≈ {round(hoverY)}
              </p>
            )}
          </>
        ) : (
          <p className="absolute inset-0 grid place-items-center text-chalk-soft">
            Drawing the graph…
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3 text-[1.15em] text-chalk-blue">
        <Tex math={label} />
        <StepBadge result={scene.verification.steps[0]} />
      </div>
    </div>
  );
}
