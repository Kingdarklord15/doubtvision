"use client";
import "mafs/core.css";
import { Coordinates, Mafs, Plot, Point, Text, Theme } from "mafs";
import { useReducedMotion } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { StepBadge } from "@/components/Badges";
import { RichText, Tex } from "@/components/Tex";
import { Heading, type TemplateProps } from "./shared";

type Fn = (x: number) => number;

/** math.js is loaded lazily, only when a graph scene appears. */
function useCompiled(expr: string): Fn | null {
  const [fn, setFn] = useState<Fn | null>(null);
  useEffect(() => {
    let alive = true;
    import("mathjs").then(({ compile }) => {
      try {
        const c = compile(expr);
        const f: Fn = (x) => {
          try {
            const y = c.evaluate({ x });
            return typeof y === "number" ? y : NaN;
          } catch {
            return NaN;
          }
        };
        if (alive) setFn(() => f);
      } catch {
        if (alive) setFn(null);
      }
    });
    return () => {
      alive = false;
    };
  }, [expr]);
  return fn;
}

export function GraphScene({ scene }: TemplateProps<"graph">) {
  const { heading, fn: expr, label, xRange, yRange, points } = scene.onScreen;
  const f = useCompiled(expr);
  const reduce = useReducedMotion();
  const [x0, x1] = xRange;
  const [animTo, setDrawTo] = useState(x0);
  const drawTo = reduce ? x1 : animTo;

  // "Draw" animation: extend the plotted domain over ~1.6 s.
  useEffect(() => {
    if (!f || reduce) return;
    let raf = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / 1600);
      setDrawTo(x0 + (x1 - x0) * p);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [f, x0, x1, reduce]);

  const yr = useMemo<[number, number]>(() => {
    if (yRange) return yRange;
    if (!f) return [-5, 5];
    const ys: number[] = [];
    for (let k = 0; k <= 60; k++) {
      const y = f(x0 + ((x1 - x0) * k) / 60);
      if (Number.isFinite(y)) ys.push(y);
    }
    const lo = Math.min(...ys, 0);
    const hi = Math.max(...ys, 0);
    const pad = (hi - lo || 2) * 0.1;
    return [lo - pad, hi + pad];
  }, [f, yRange, x0, x1]);

  const step = (span: number) => {
    const raw = span / 6;
    const mag = 10 ** Math.floor(Math.log10(raw));
    return [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  };

  return (
    <div className="flex h-full flex-col items-center justify-center gap-3">
      <Heading>
        <RichText text={heading} />
      </Heading>
      <div className="w-full max-w-3xl overflow-hidden rounded-xl border border-white/10" aria-label={`Graph of ${label}`} role="img">
        {f ? (
          <Mafs height={280} viewBox={{ x: [x0, x1], y: yr }} preserveAspectRatio={false} pan={false} zoom={false}>
            <Coordinates.Cartesian xAxis={{ lines: step(x1 - x0) }} yAxis={{ lines: step(yr[1] - yr[0]) }} />
            {drawTo > x0 && <Plot.OfX y={f} domain={[x0, drawTo]} color="#5eead4" weight={3} />}
            {drawTo >= x1 &&
              points?.map((p, i) => {
                const y = f(p.x);
                if (!Number.isFinite(y)) return null;
                return (
                  <g key={i}>
                    <Point x={p.x} y={y} color={Theme.yellow} />
                    {p.label && (
                      <Text x={p.x} y={y} attach="ne" attachDistance={12} size={16} color="#fde68a">
                        {p.label}
                      </Text>
                    )}
                  </g>
                );
              })}
          </Mafs>
        ) : (
          <div className="flex h-[280px] items-center justify-center text-white/50">Drawing graph…</div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xl text-teal-200">
        <Tex math={label} />
        <StepBadge result={scene.verification.steps[0]} />
      </div>
    </div>
  );
}
