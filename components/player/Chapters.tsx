"use client";
import { TEMPLATE_LABEL } from "@/components/templates";
import type { VerifiedScene } from "@/lib/schema/lesson";

/** The lesson's timeline: one segment per scene. The current one fills up as the voice goes on. */
export function Chapters({
  scenes,
  index,
  progress,
  onGo,
}: {
  scenes: (VerifiedScene | undefined)[];
  index: number;
  progress: number;
  onGo(index: number): void;
}) {
  return (
    <ol className="flex gap-1" aria-label="Scenes">
      {scenes.map((scene, i) => {
        const name = scene ? TEMPLATE_LABEL[scene.template] : "Next…";
        const filled = i < index ? 1 : i === index ? progress : 0;
        return (
          <li key={i} className="min-w-0 flex-1">
            <button
              type="button"
              onClick={() => onGo(i)}
              disabled={!scene}
              aria-current={i === index ? "step" : undefined}
              aria-label={`Scene ${i + 1}: ${name}`}
              className="block w-full rounded-sm pb-1 pt-2 text-left text-sm outline-offset-0 disabled:opacity-50"
            >
              <span className="block h-2 overflow-hidden rounded-full bg-ink/20">
                <span
                  className="block h-full origin-left rounded-full bg-board transition-transform duration-300"
                  style={{ transform: `scaleX(${filled})` }}
                />
              </span>
              <span className={`mt-1 hidden truncate sm:block ${i === index ? "font-bold" : ""}`}>
                {name}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
