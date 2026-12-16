"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { SceneBadge } from "@/components/Badges";
import { Icon } from "@/components/Icon";
import { SceneRenderer } from "@/components/templates";
import { speak, splitSentences, type SpeakHandle } from "@/lib/client/narration";
import type { VerifiedScene } from "@/lib/schema/lesson";

/** A single checked scene played inline in the chat ("Show again"). */
export function MiniScene({ scene }: { scene: VerifiedScene }) {
  const [playing, setPlaying] = useState(false);
  const [sentence, setSentence] = useState(0);
  const sentences = splitSentences(scene.narration);
  const speech = useRef<SpeakHandle | null>(null);

  useEffect(() => () => speech.current?.cancel(), []);

  function play() {
    speech.current?.cancel();
    setPlaying(true);
    setSentence(0);
    speech.current = speak({
      sentences,
      startAt: 0,
      rate: 1,
      mode: "browser",
      onSentence: setSentence,
      onEnd: () => setPlaying(false),
    });
  }

  return (
    <div className="board mt-2 rounded-lg" style={{ "--stage-min": "12px" } as CSSProperties}>
      <div className="flex items-center justify-between px-3 pt-2">
        <SceneBadge v={scene.verification} />
        <button
          type="button"
          onClick={play}
          className="inline-flex h-9 items-center gap-1.5 rounded-md px-2 text-chalk-yellow hover:bg-chalk/10"
        >
          <Icon name={playing ? "replay" : "play"} className="h-4 w-4" />
          {playing ? "Replay" : "Play"}
        </button>
      </div>
      <div className="stage h-64">
        <div className="stage-text px-3">
          <SceneRenderer scene={scene} progress={playing ? (sentence + 1) / sentences.length : 1} />
        </div>
      </div>
      <p className="min-h-10 px-3 pb-2 text-center text-sm">{playing && sentences[sentence]}</p>
    </div>
  );
}
