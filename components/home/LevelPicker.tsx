import { LEVELS } from "@/lib/client/levels";
import type { Level } from "@/lib/schema/lesson";

export function LevelPicker({ value, onChange }: { value: Level; onChange(level: Level): void }) {
  return (
    <fieldset className="flex rounded-lg border-2 border-chalk/30 p-0.5 max-sm:w-full">
      <legend className="sr-only">Your level</legend>
      {LEVELS.map((level) => (
        <label key={level.value} className="cursor-pointer text-center max-sm:flex-auto">
          <input
            type="radio"
            name="level"
            checked={value === level.value}
            onChange={() => onChange(level.value)}
            className="peer sr-only"
          />
          <span className="block whitespace-nowrap rounded-md px-2 py-2 font-semibold text-chalk-soft peer-checked:bg-chalk peer-checked:text-ink peer-focus-visible:outline-3 peer-focus-visible:outline-chalk-yellow sm:px-3">
            {level.label}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
