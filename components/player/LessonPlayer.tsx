"use client";
import { useEffect, useState } from "react";
import { useFullscreen } from "@/lib/client/use-fullscreen";
import { usePlayback } from "@/lib/client/use-playback";
import { useShortcuts } from "@/lib/client/use-shortcuts";
import type { Lesson, VerifiedScene } from "@/lib/schema/lesson";
import { Board } from "./Board";
import { Chapters } from "./Chapters";
import { Controls } from "./Controls";
import { PracticeCard } from "./PracticeCard";

interface LessonPlayerProps {
  /** null until the AI has written the lesson's title. */
  lesson: Omit<Lesson, "scenes"> | null;
  /** undefined = that scene is still being made. */
  scenes: (VerifiedScene | undefined)[];
  /** What is happening now, while the lesson is still being made. */
  status?: string;
  naturalVoice?: boolean;
  /** Start on its own (the student just pressed "Explain it"). */
  autoPlay?: boolean;
  onAsk(sceneIndex: number): void;
  onSceneChange(sceneIndex: number): void;
}

/** The board, its timeline and its buttons. The playing itself is in usePlayback. */
export function LessonPlayer(props: LessonPlayerProps) {
  const {
    lesson,
    scenes,
    status,
    naturalVoice = false,
    autoPlay = false,
    onAsk,
    onSceneChange,
  } = props;
  const player = usePlayback({ scenes, autoPlay, naturalVoice });
  const { screen, toggleFullscreen } = useFullscreen();
  const [captions, setCaptions] = useState(true);
  const toggleCaptions = () => setCaptions((on) => !on);

  useEffect(() => onSceneChange(player.index), [player.index, onSceneChange]);

  useShortcuts({
    " ": player.playPause,
    k: player.playPause,
    ArrowRight: player.next,
    ArrowLeft: player.previous,
    r: player.replay,
    m: player.toggleMute,
    c: toggleCaptions,
    f: () => toggleFullscreen?.(),
  });

  const isFirst = player.index === 0;
  const isLast = !status && player.index === scenes.length - 1;
  const practice = lesson?.practiceQuestion;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {/* Full screen shows exactly this part. */}
      <div ref={screen} className="frame flex min-h-0 flex-1 flex-col">
        <Board
          player={player}
          lessonId={lesson?.id}
          captions={captions}
          waitingMessage={isFirst ? (status ?? "Opening your lesson…") : "Checking the next scene…"}
          onAsk={() => {
            player.pause();
            onAsk(player.index);
          }}
        />
        <div className="px-1 pt-1.5">
          <Chapters
            scenes={scenes}
            index={player.index}
            progress={player.started ? player.progress : 0}
            onGo={player.goTo}
          />
          <Controls
            player={player}
            naturalVoice={naturalVoice}
            captions={captions}
            onCaptions={toggleCaptions}
            onFullscreen={toggleFullscreen}
          />
        </div>
      </div>

      {isLast && practice?.question && (
        <PracticeCard question={practice.question} answer={practice.answer} />
      )}
    </div>
  );
}
