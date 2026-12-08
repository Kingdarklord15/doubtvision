import type { Level } from "@/lib/schema/lesson";

export const LEVELS: { value: Level; label: string }[] = [
  { value: "class10", label: "Class 10" },
  { value: "class12", label: "Class 12 / JEE" },
  { value: "college", label: "College" },
];

export const levelLabel = (l: string) => LEVELS.find((x) => x.value === l)?.label ?? l;
