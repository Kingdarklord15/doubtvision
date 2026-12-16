"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SceneBadge } from "@/components/Badges";
import { Icon } from "@/components/Icon";
import { ReportButton } from "@/components/ReportButton";
import { SceneRenderer } from "@/components/templates";
import { prefetchAudio, preloadVoices, speak, splitSentences, type VoiceMode } from "@/lib/client/narration";
import type { Lesson, VerifiedScene } from "@/lib/schema/lesson";
import { Chapters } from "./Chapters";
import { Controls, SPEEDS } from "./Controls";
import { PracticeCard } from "./PracticeCard";

const DEFAULT_SPEED = 1.25;

function savedSpeed(): number {
  try {
    const speed = Number(localStorage.getItem("dv:speed"));
    return SPEEDS.includes(speed) ? speed : DEFAULT_SPEED;
  } catch {
    return DEFAULT_SPEED;
  }
}

export interface PlayerProps {
  /** null until the AI has written the lesson's title. */
  lesson: Omit<Lesson, "scenes"> | null;
  /** Length = total scene count; undefined = still being checked. */
  scenes: (VerifiedScene | undefined)[];
  /** What is happening now, while the lesson is still being made. */
  statusMessage?: string;
  serverTts?: boolean;
  /** Start on its own (the student just pressed "Explain it"). */
  autoPlay?: boolean;
  onAsk(index: number): void;
  onSceneChange(index: number): void;
}

export function LessonPlayer({ lesson, scenes, statusMessage, serverTts = false, autoPlay = false, onAsk, onSceneChange }: PlayerProps) {
  const [index, setIndex] = useState(0);
  const [sentence, setSentence] = useState(0);
  const [playing, setPlaying] = useState(autoPlay);
  const [started, setStarted] = useState(autoPlay);
  const [finished, setFinished] = useState(false);
  const [restart, setRestart] = useState(0); // add 1 to say the current scene again
  const [speed, setSpeedState] = useState(DEFAULT_SPEED);
  const [captions, setCaptions] = useState(true);
  const [voice, setVoice] = useState<VoiceMode>("browser");
  const [canFullscreen, setCanFullscreen] = useState(false);
  const screen = useRef<HTMLDivElement>(null);

  // Things only the browser knows: the student's saved speed, its voices, full screen support.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSpeedState(savedSpeed());
    setCanFullscreen(document.fullscreenEnabled ?? false);
    preloadVoices();
  }, []);
  // Prefer the natural server voice once we know it is available.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (serverTts) setVoice((v) => (v === "browser" ? "server" : v));
  }, [serverTts]);

  const scene = scenes[index];
  const narration = scene?.narration ?? "";
  const sentences = useMemo(() => (narration ? splitSentences(narration) : []), [narration]);
  const nextNarration = scenes[index + 1]?.narration;

  // Latest values for the narration effect below, which must not restart when they change.
  const latest = useRef({ sentence, total: scenes.length });
  useEffect(() => {
    latest.current = { sentence, total: scenes.length };
  }, [sentence, scenes.length]);

  // Fetch the natural voice for this scene and the next while the current one plays.
  useEffect(() => {
    if (voice !== "server") return;
    prefetchAudio(sentences);
    if (nextNarration) prefetchAudio(splitSentences(nextNarration));
  }, [voice, sentences, nextNarration]);

  useEffect(() => onSceneChange(index), [index, onSceneChange]);

  // Narration drives playback: speak the current scene, move on when the speech ends.
  useEffect(() => {
    if (!playing || !sentences.length) return;
    const speech = speak({
      sentences,
      startAt: Math.min(latest.current.sentence, sentences.length - 1),
      rate: speed,
      mode: voice,
      onSentence: setSentence,
      onEnd: () => {
        if (index < latest.current.total - 1) {
          setSentence(0);
          setIndex(index + 1);
        } else {
          setPlaying(false);
          setFinished(true);
        }
      },
    });
    return () => speech.cancel();
  }, [playing, sentences, index, speed, voice, restart]);

  // We were waiting for one more scene, but the lesson turned out to be complete.
  useEffect(() => {
    if (scenes.length && index > scenes.length - 1) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setIndex(scenes.length - 1);
      setPlaying(false);
      setFinished(true);
    }
  }, [index, scenes.length]);

  const go = useCallback(
    (to: number) => {
      setIndex(Math.max(0, Math.min(scenes.length - 1, to)));
      setSentence(0);
      setRestart((n) => n + 1);
      setFinished(false);
    },
    [scenes.length],
  );

  const playPause = useCallback(() => {
    setStarted(true);
    if (finished) go(0);
    setPlaying(!playing);
  }, [finished, go, playing]);

  const replay = useCallback(() => {
    setStarted(true);
    setPlaying(true);
    go(index);
  }, [go, index]);

  const fullscreen = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen();
    else screen.current?.requestFullscreen().catch(() => {});
  }, []);

  const setSpeed = (s: number) => {
    setSpeedState(s);
    try {
      localStorage.setItem("dv:speed", String(s));
    } catch {}
  };

  // Keyboard controls (ignored while typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || target.closest("input, textarea, select, dialog")) return;
      if (e.key === " " && target.closest("button, a, summary")) return; // let the focused button handle it
      const actions: Record<string, () => void> = {
        " ": playPause,
        k: playPause,
        ArrowRight: () => scenes[index + 1] && go(index + 1),
        ArrowLeft: () => go(index - 1),
        r: replay,
        c: () => setCaptions((on) => !on),
        m: () => setVoice((v) => (v !== "silent" ? "silent" : serverTts ? "server" : "browser")),
        f: fullscreen,
      };
      const action = actions[e.key];
      if (!action) return;
      e.preventDefault();
      action();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullscreen, go, index, playPause, replay, scenes, serverTts]);

  // Before the lesson starts, and after it ends, a scene is shown complete.
  const progress = started && !finished && sentences.length ? (sentence + 1) / sentences.length : 1;
  const issues = scene?.verification.badge === "unverified" ? scene.verification.issues : [];
  const practice = lesson?.practiceQuestion;
  const atEnd = !statusMessage && index === scenes.length - 1;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* The board and its ledge. Full screen shows exactly this part. */}
      <div ref={screen} className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border-[6px] border-frame bg-frame shadow-md">
        <section
          aria-label={`Scene ${index + 1}`}
          className="board flex min-h-[26rem] flex-1 flex-col rounded-md max-lg:h-[62dvh] lg:min-h-[20rem]"
        >
          <div className="flex h-12 shrink-0 items-center justify-between gap-2 px-3">
            {scene ? <SceneBadge v={scene.verification} /> : <span />}
            {scene && lesson && (
              <div className="flex items-center gap-1 text-sm">
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    onAsk(index);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md px-2 text-chalk-yellow hover:bg-chalk/10"
                >
                  <Icon name="chat" className="h-4 w-4" />
                  Ask about this step
                </button>
                <ReportButton
                  lessonId={lesson.id}
                  kind="scene"
                  sceneId={scene.id}
                  context={{ index, template: scene.template }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md px-2 text-chalk-soft hover:bg-chalk/10"
                />
              </div>
            )}
          </div>

          <div className="stage min-h-0 flex-1">
            <div className="stage-text px-4 sm:px-8">
              {scene ? (
                <div key={index} className="scene-in h-full">
                  <SceneRenderer scene={scene} progress={progress} />
                </div>
              ) : (
                <div role="status" className="grid h-full place-items-center text-[1.2em] text-chalk-soft">
                  <p className="animate-pulse">{index === 0 ? (statusMessage ?? "Opening your lesson…") : "Checking the next scene…"}</p>
                </div>
              )}
            </div>
          </div>

          {issues.length > 0 && (
            <details className="mx-3 text-sm text-warn">
              <summary className="cursor-pointer">Why is this unverified?</summary>
              <ul className="max-h-28 list-disc space-y-1 overflow-y-auto pl-5">
                {issues.slice(0, 4).map((issue, i) => (
                  <li key={i}>{issue}</li>
                ))}
              </ul>
            </details>
          )}

          {/* This row keeps its height, so captions never cover or move the scene. */}
          <div className="grid h-[4.5rem] shrink-0 place-items-center px-4" aria-live="polite">
            {!started && scene ? (
              <button
                type="button"
                onClick={playPause}
                className="inline-flex items-center gap-2 rounded-lg bg-chalk-yellow px-6 py-3 text-lg font-bold text-ink hover:brightness-105"
              >
                <Icon name="play" />
                Start lesson
              </button>
            ) : (
              started &&
              captions && <p className="caption max-w-[60ch] text-balance text-center text-lg leading-snug">{sentences[sentence]}</p>
            )}
          </div>
        </section>

        <div className="px-2 pb-1 pt-1">
          <Chapters scenes={scenes} index={index} progress={started ? progress : 0} onGo={go} />
          <Controls
            playing={playing}
            hasPrevious={index > 0}
            hasNext={!!scenes[index + 1]}
            speed={speed}
            voice={voice}
            naturalVoice={serverTts}
            captions={captions}
            onPlayPause={playPause}
            onPrevious={() => go(index - 1)}
            onNext={() => go(index + 1)}
            onReplay={replay}
            onSpeed={setSpeed}
            onVoice={setVoice}
            onCaptions={() => setCaptions((on) => !on)}
            onFullscreen={canFullscreen ? fullscreen : undefined}
          />
        </div>
      </div>

      {atEnd && practice?.question && <PracticeCard question={practice.question} answer={practice.answer} />}
    </div>
  );
}
