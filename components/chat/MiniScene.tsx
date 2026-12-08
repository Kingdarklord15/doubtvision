"use client";
import { useEffect, useRef, useState } from "react";
import { SceneBadge } from "@/components/Badges";
import { SceneRenderer } from "@/components/templates";
import { speak, splitSentences, type SpeakHandle } from "@/lib/client/narration";
import type { VerifiedScene } from "@/lib/schema/lesson";

/** A single checked scene played inline in the chat ("Show again"). */
export function MiniScene({ scene }: { scene: VerifiedScene }) {
  const [playing, setPlaying] = useState(false);
  const [sentence, setSentence] = useState(0);
  const sentences = splitSentences(scene.narration);
  const h = useRef<SpeakHandle | null>(null);

  useEffect(() => () => h.current?.cancel(), []);

  function play() {
    h.current?.cancel();
    setPlaying(true);
    setSentence(0);
    h.current = speak({
      sentences,
      startAt: 0,
      rate: 1,
      mode: "browser",
      onSentence: setSentence,
      onEnd: () => setPlaying(false),
    });
  }

  return (
    <div className="mt-2 overflow-hidden rounded-xl border border-white/10 bg-[#0b0e14]">
      <div className="flex items-center justify-between px-2 pt-2">
        <SceneBadge v={scene.verification} />
        <button type="button" onClick={play} className="rounded-md bg-amber-300 px-2 py-1 text-xs font-semibold text-black">
          {playing ? "↺ Replay" : "▶ Play"}
        </button>
      </div>
      <div className="h-64 origin-top scale-[0.8] px-2">
        <SceneRenderer scene={scene} progress={playing ? (sentence + 1) / sentences.length : 1} />
      </div>
      {playing && <p className="px-3 pb-2 text-center text-xs text-white/80">{sentences[sentence]}</p>}
    </div>
  );
}
