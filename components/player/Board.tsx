"use client";
import { SceneBadge } from "@/components/Badges";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { ReportButton } from "@/components/ReportButton";
import { SceneRenderer } from "@/components/templates";
import type { Playback } from "@/lib/client/use-playback";
import { ChalkLoader } from "./ChalkLoader";

interface BoardProps {
  player: Playback;
  lessonId?: string;
  captions: boolean;
  /** Shown while there is no scene to draw yet. */
  waitingMessage: string;
  onAsk(): void;
}

const TOP_BUTTON =
  "inline-flex h-10 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-sm hover:bg-chalk/10 sm:px-2.5 sm:text-base";

/** The green board: badge and buttons on top, the scene in the middle, captions below. */
export function Board({ player, lessonId, captions, waitingMessage, onAsk }: BoardProps) {
  const { index, scene, started } = player;
  const problems = scene?.verification.badge === "unverified" ? scene.verification.issues : [];

  return (
    <section
      aria-label={`Scene ${index + 1}`}
      className="board flex min-h-[26rem] flex-1 flex-col rounded-md max-lg:h-[62dvh] lg:min-h-[20rem]"
    >
      <div className="flex h-13 shrink-0 items-center justify-between gap-2 px-3">
        {scene && <SceneBadge v={scene.verification} />}
        {scene && lessonId && (
          <div className="ml-auto flex items-center gap-1">
            <button type="button" onClick={onAsk} className={`${TOP_BUTTON} text-chalk-yellow`}>
              <Icon name="chat" className="h-4 w-4" />
              Ask about this step
            </button>
            <ReportButton
              lessonId={lessonId}
              kind="scene"
              sceneId={scene.id}
              context={{ index, template: scene.template }}
              className={`${TOP_BUTTON} text-chalk-soft`}
            />
          </div>
        )}
      </div>

      <div className="stage min-h-0 flex-1">
        <div className="stage-text px-4 sm:px-8">
          {scene ? (
            <div key={index} className="scene-in h-full">
              <SceneRenderer scene={scene} progress={player.progress} />
            </div>
          ) : (
            <ChalkLoader message={waitingMessage} />
          )}
        </div>
      </div>

      {problems.length > 0 && (
        <details className="mx-3 text-sm text-warn">
          <summary className="cursor-pointer">Why is this unverified?</summary>
          <ul className="max-h-28 list-disc space-y-1 overflow-y-auto pl-5">
            {problems.slice(0, 4).map((problem, i) => (
              <li key={i}>{problem}</li>
            ))}
          </ul>
        </details>
      )}

      {/* This row keeps its height, so captions never cover or move the scene. */}
      <div className="grid h-20 shrink-0 place-items-center px-4" aria-live="polite">
        {!started && scene && (
          <Button look="chalk" size="big" onClick={player.playPause}>
            <Icon name="play" />
            Start lesson
          </Button>
        )}
        {started && captions && (
          <p className="caption max-w-[60ch] text-balance text-center text-lg leading-snug sm:text-xl">
            {player.caption}
          </p>
        )}
      </div>
    </section>
  );
}
