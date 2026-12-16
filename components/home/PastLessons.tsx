import Link from "next/link";
import type { HistoryItem } from "@/lib/client/history";
import { levelLabel } from "@/lib/client/levels";

export function PastLessons({ lessons, onClear }: { lessons: HistoryItem[]; onClear(): void }) {
  return (
    <section>
      <div className="flex items-baseline justify-between">
        <h2 className="text-2xl font-bold">Your past lessons</h2>
        <button type="button" onClick={onClear} className="text-ink-soft hover:underline">
          Clear all
        </button>
      </div>
      <ul className="mt-4 max-h-80 divide-y divide-rule overflow-y-auto border-y border-rule">
        {lessons.map((lesson) => (
          <li key={lesson.id}>
            <Link
              href={`/lesson/${lesson.id}`}
              prefetch={false}
              className="block py-3 hover:bg-pen/5"
            >
              <span className="block truncate text-lg font-semibold">{lesson.title}</span>
              <span className="block truncate text-ink-soft">
                {levelLabel(lesson.level)}: {lesson.doubt}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
