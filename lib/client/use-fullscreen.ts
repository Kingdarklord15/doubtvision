"use client";
import { useEffect, useRef, useState } from "react";

/** Put `screen` on the element to enlarge. `toggleFullscreen` is undefined where the browser can't do it (iPhone). */
export function useFullscreen() {
  const screen = useRef<HTMLDivElement>(null);
  const [supported, setSupported] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setSupported(document.fullscreenEnabled ?? false), []);

  function toggle() {
    if (document.fullscreenElement) document.exitFullscreen();
    else screen.current?.requestFullscreen().catch(() => {});
  }

  return { screen, toggleFullscreen: supported ? toggle : undefined };
}
