"use client";
import { useEffect, useRef } from "react";

/**
 * Keyboard shortcuts for the whole page, for example { r: replay }.
 * They are ignored while the student is typing.
 */
export function useShortcuts(actions: Record<string, () => void>) {
  // Keep the newest actions here, so the listener below is added only once.
  const latest = useRef(actions);
  useEffect(() => {
    latest.current = actions;
  });

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (target.closest("input, textarea, select, dialog")) return;
      if (event.key === " " && target.closest("button, a, summary")) return; // space presses the focused button

      const action = latest.current[event.key];
      if (!action) return;
      event.preventDefault();
      action();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
