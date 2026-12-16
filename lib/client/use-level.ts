"use client";
import { useEffect, useState } from "react";
import { LEVELS } from "@/lib/client/levels";
import type { Level } from "@/lib/schema/lesson";

/** The student's level, remembered in this browser. */
export function useLevel() {
  const [level, setLevel] = useState<Level>("class12");

  useEffect(() => {
    try {
      const saved = localStorage.getItem("dv:level");
      const known = LEVELS.find((l) => l.value === saved);
      // Browser storage can only be read after the page has loaded.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (known) setLevel(known.value);
    } catch {
      /* storage is blocked: keep the default */
    }
  }, []);

  function chooseLevel(next: Level) {
    setLevel(next);
    try {
      localStorage.setItem("dv:level", next);
    } catch {
      /* storage is blocked: the choice lasts until the page closes */
    }
  }

  return [level, chooseLevel] as const;
}
