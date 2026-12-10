"use client";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SceneBadge } from "@/components/Badges";
import { ReportButton } from "@/components/ReportButton";
import { RichText } from "@/components/Tex";
import { SceneRenderer, TEMPLATE_LABEL } from "@/components/templates";
import { prefetchAudio, preloadVoices, speak, splitSentences, type SpeakHandle, type VoiceMode } from "@/lib/client/narration";
import type { Lesson, VerifiedScene } from "@/lib/schema/lesson";

const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2] as const;
type Speed = (typeof SPEEDS)[number];

function savedSpeed(): Speed {
  try {
    const v = Number(localStorage.getItem("dv:speed"));
    return (SPEEDS as readonly number[]).includes(v) ? (v as Speed) : 1.25;
  } catch {
    return 1.25;
  }
}

export interface PlayerProps {
  lesson: Omit<Lesson, "scenes">;
  /** Length = total scene count; undefined = still being checked. */
  scenes: (VerifiedScene | undefined)[];
  statusMessage?: string;
  serverTts?: boolean;
  onAsk(index: number): void;
  onSceneChange?(index: number): void;
}

export function LessonPlayer({ lesson, scenes, statusMessage, serverTts, onAsk, onSceneChange }: PlayerProps) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [speed, setSpeedState] = useState<Speed>(1.25);
  const [captions, setCaptions] = useState(true);
  const [voice, setVoice] = useState<VoiceMode>("browser");
  const setSpeed = (s: Speed) => {
    setSpeedState(s);
    try {
      localStorage.setItem("dv:speed", String(s));
    } catch {}
  };

  // After hydration: restore the student's speed, warm up voices, prefer the natural server voice.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSpeedState(savedSpeed());
    preloadVoices();
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (serverTts) setVoice((v) => (v === "browser" ? "server" : v));
  }, [serverTts]);
  const [sentence, setSentence] = useState(0);
  const [synced, setSynced] = useState(false);
  const [finished, setFinished] = useState(false);
  const [showAnswer, setShowAnswer] = useState(false);
  const [token, setToken] = useState(0); // bump to restart narration
  const [sidebar, setSidebar] = useState(true);
  const reduce = useReducedMotion();

  const scene = scenes[index];
  const sentences = useMemo(() => (scene ? splitSentences(scene.narration) : []), [scene]);
  const sentenceRef = useRef(0);
  useEffect(() => {
    sentenceRef.current = sentence;
  }, [sentence]);
  const handle = useRef<SpeakHandle | null>(null);

  // Fetch the natural voice for this scene and the next while the current one plays.
  useEffect(() => {
    if (voice !== "server") return;
    if (scene) prefetchAudio(splitSentences(scene.narration), lesson.language);
    const nxt = scenes[index + 1];
    if (nxt) prefetchAudio(splitSentences(nxt.narration), lesson.language);
  }, [voice, scene, scenes, index, lesson.language]);

  useEffect(() => onSceneChange?.(index), [index, onSceneChange]);

  // Narration drives playback: speak the current scene, advance when speech ends.
  useEffect(() => {
    if (!playing || !scene) return;
    const h = speak({
      sentences,
      startAt: Math.min(sentenceRef.current, Math.max(0, sentences.length - 1)),
      rate: speed,
      mode: voice,
      lang: lesson.language,
      onSentence: setSentence,
      onEnd: () => {
        if (index < scenes.length - 1) {
          setSentence(0);
          setIndex((i) => i + 1);
        } else {
          setPlaying(false);
          setFinished(true);
        }
      },
    });
    handle.current = h;
    return () => h.cancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, scene, index, speed, voice, token]);

  useEffect(() => () => handle.current?.cancel(), []);

  // The lesson finished streaming while we waited on the "coming next" slot: end instead of waiting.
  useEffect(() => {
    if (scenes.length && index > scenes.length - 1) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setIndex(scenes.length - 1);
      setPlaying(false);
      setFinished(true);
    }
  }, [index, scenes.length]);

  const go = useCallback(
    (i: number) => {
      const next = Math.max(0, Math.min(scenes.length - 1, i));
      setIndex(next);
      setSentence(0);
      setSynced(playing);
      setToken((t) => t + 1);
      if (next < scenes.length - 1) setFinished(false);
    },
    [playing, scenes.length],
  );

  const togglePlay = useCallback(() => {
    setStarted(true);
    if (!playing) setSynced(true);
    if (finished && !playing) {
      setFinished(false);
      setIndex(0);
      setSentence(0);
    }
    setPlaying((p) => !p);
  }, [finished, playing]);

  const replay = useCallback(() => {
    setSentence(0);
    setSynced(true);
    setStarted(true);
    setPlaying(true);
    setToken((t) => t + 1);
  }, []);

  // Keyboard controls (ignored while typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable=true], dialog")) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === " " || e.key === "k") {
        if (t.tagName === "BUTTON" && e.key === " ") return; // let the focused button handle it
        e.preventDefault();
        togglePlay();
      } else if (e.key === "ArrowRight") go(index + 1);
      else if (e.key === "ArrowLeft") go(index - 1);
      else if (e.key === "r") replay();
      else if (e.key === "c") setCaptions((c) => !c);
      else if (e.key === "m") setVoice((v) => (v === "silent" ? "browser" : "silent"));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, index, replay, togglePlay]);

  const progress = synced && sentences.length ? (sentence + 1) / sentences.length : 1;
  const caption = sentences[sentence] ?? "";
  const ready = scenes.filter(Boolean).length;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      {/* Lesson header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h1 className="truncate text-lg font-semibold text-white">{lesson.title}</h1>
          <p className="text-sm text-amber-200/90">{lesson.assumedMeaning}</p>
          {lesson.visualLimitations && <p className="mt-1 text-sm text-white/60">ℹ {lesson.visualLimitations}</p>}
        </div>
        {statusMessage && (
          <span role="status" className="flex items-center gap-2 rounded-full bg-white/5 px-3 py-1 text-sm text-white/70">
            <span className="h-2 w-2 animate-pulse rounded-full bg-amber-300" aria-hidden />
            {statusMessage} · {ready} scene{ready === 1 ? "" : "s"} ready
          </span>
        )}
      </div>

      <div className="flex min-h-0 flex-1 gap-3">
        {/* Scene list sidebar */}
        {sidebar && (
          <nav aria-label="Scenes" className="hidden w-44 shrink-0 overflow-y-auto rounded-xl border border-white/10 p-2 md:block">
            <ol className="space-y-1">
              {scenes.map((s, i) => (
                <li key={i}>
                  <button
                    type="button"
                    onClick={() => go(i)}
                    disabled={!s}
                    aria-current={i === index ? "step" : undefined}
                    className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm ${
                      i === index ? "bg-amber-300/15 text-amber-100" : "text-white/70 hover:bg-white/5"
                    } disabled:opacity-40`}
                  >
                    <span className="w-4 text-white/40">{i + 1}</span>
                    <span className="flex-1 truncate">{s ? TEMPLATE_LABEL[s.template] : "Checking…"}</span>
                    {s && (
                      <span
                        aria-label={s.verification.badge}
                        className={
                          s.verification.badge === "verified"
                            ? "text-emerald-300"
                            : s.verification.badge === "reviewed"
                              ? "text-sky-300"
                              : "text-amber-300"
                        }
                      >
                        {s.verification.badge === "verified" ? "✓" : s.verification.badge === "reviewed" ? "•" : "⚠"}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ol>
          </nav>
        )}

        <div className="flex min-w-0 flex-1 flex-col gap-2">
          {/* Stage */}
          <section
            aria-label={`Scene ${index + 1} of ${scenes.length}`}
            className="relative aspect-[3/4] max-h-[68vh] w-full sm:aspect-video sm:max-h-[62vh] overflow-hidden rounded-2xl border border-white/10 bg-[#0b0e14]"
          >
            {scene && (
              <div className="absolute left-3 top-3 z-10 flex items-center gap-2">
                <SceneBadge v={scene.verification} />
              </div>
            )}
            {scene && (
              <div className="absolute right-3 top-3 z-10 flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false);
                    onAsk(index);
                  }}
                  aria-label="Ask about this step"
                  className="rounded-md bg-white/10 px-2 py-1 text-sm text-white hover:bg-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300"
                >
                  💬<span className="hidden sm:inline"> Ask about this step</span>
                </button>
                <ReportButton lessonId={lesson.id} kind="scene" sceneId={scene.id} context={{ index, template: scene.template }} />
              </div>
            )}

            <div className="absolute inset-0 px-4 pb-20 pt-14 sm:px-10 sm:pb-16">
              <AnimatePresence mode="wait">
                {scene ? (
                  <motion.div
                    key={`${scene.id}-${index}`}
                    className="h-full"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: reduce ? 0 : 0.3 }}
                  >
                    <SceneRenderer scene={scene} progress={progress} />
                  </motion.div>
                ) : (
                  <motion.div
                    key="wait"
                    className="flex h-full flex-col items-center justify-center gap-3 text-white/70"
                    role="status"
                    aria-live="polite"
                  >
                    <span className="h-6 w-6 animate-spin rounded-full border-2 border-white/15 border-t-amber-300" aria-hidden />
                    <span>Checking this step…</span>
                    <span className="text-xs text-white/40">It plays as soon as its math and review checks finish.</span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {captions && started && scene && caption && (
              <div className="absolute inset-x-0 bottom-3 flex justify-center px-4" aria-live="polite">
                <p className="max-w-3xl rounded-lg bg-black/75 px-3 py-1.5 text-center text-base text-white sm:text-lg">{caption}</p>
              </div>
            )}

            {!started && (
              <button
                type="button"
                onClick={togglePlay}
                className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-black/55 text-white"
                aria-label="Start lesson"
              >
                <span className="flex h-20 w-20 items-center justify-center rounded-full bg-amber-300 text-3xl text-black shadow-lg">▶</span>
                <span className="text-lg">Start lesson</span>
              </button>
            )}

            {scene && scene.verification.badge === "unverified" && scene.verification.issues.length > 0 && (
              <details className="absolute bottom-14 left-3 z-10 max-w-md rounded-lg bg-amber-950/90 px-3 py-2 text-xs text-amber-100">
                <summary className="cursor-pointer">⚠ Why unverified?</summary>
                <ul className="mt-1 list-disc space-y-1 pl-4">
                  {scene.verification.issues.slice(0, 4).map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ul>
              </details>
            )}
          </section>

          {/* Controls */}
          <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="Player controls">
            <CtrlButton label="Previous scene (←)" onClick={() => go(index - 1)} disabled={index === 0}>
              ⏮
            </CtrlButton>
            <CtrlButton label={playing ? "Pause (Space)" : "Play (Space)"} onClick={togglePlay} primary>
              {playing ? "⏸" : "▶"}
            </CtrlButton>
            <CtrlButton label="Next scene (→)" onClick={() => go(index + 1)} disabled={index >= scenes.length - 1 || !scenes[index + 1]}>
              ⏭
            </CtrlButton>
            <CtrlButton label="Replay scene (R)" onClick={replay}>
              ↺
            </CtrlButton>
            <span className="mx-1 text-sm tabular-nums text-white/60">
              {index + 1} / {statusMessage ? "…" : scenes.length}
            </span>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1 text-sm text-white/70">
                <span>Speed</span>
                <select
                  value={speed}
                  onChange={(e) => setSpeed(Number(e.target.value) as Speed)}
                  className="rounded-md border border-white/15 bg-black/40 px-1 py-1 text-white"
                >
                  {SPEEDS.map((s) => (
                    <option key={s} value={s}>
                      {s}×
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-1 text-sm text-white/70">
                <span>Voice</span>
                <select
                  value={voice}
                  onChange={(e) => setVoice(e.target.value as VoiceMode)}
                  className="rounded-md border border-white/15 bg-black/40 px-1 py-1 text-white"
                >
                  {serverTts && <option value="server">Natural</option>}
                  <option value="browser">{serverTts ? "Browser" : "On"}</option>
                  <option value="silent">Off</option>
                </select>
              </label>
              <CtrlButton label="Captions (C)" onClick={() => setCaptions((c) => !c)} pressed={captions}>
                CC
              </CtrlButton>
              <CtrlButton label="Scene list" onClick={() => setSidebar((s) => !s)} pressed={sidebar} className="hidden md:inline-flex">
                ☰
              </CtrlButton>
            </div>
          </div>

          {/* Mobile scene strip */}
          <div className="flex gap-1 overflow-x-auto md:hidden" aria-hidden>
            {scenes.map((s, i) => (
              <button
                key={i}
                type="button"
                tabIndex={-1}
                onClick={() => go(i)}
                disabled={!s}
                className={`h-1.5 min-w-8 flex-1 rounded-full ${i === index ? "bg-amber-300" : s ? "bg-white/25" : "bg-white/10"}`}
              />
            ))}
          </div>

          {/* Practice question */}
          {(finished || index === scenes.length - 1) && ready === scenes.length && lesson.practiceQuestion.question && (
            <section aria-label="Practice question" className="rounded-xl border border-teal-300/30 bg-teal-300/5 p-4">
              <h2 className="mb-1 text-sm font-semibold uppercase tracking-wider text-teal-200">Your turn</h2>
              <p className="text-white">
                <RichText text={lesson.practiceQuestion.question} />
              </p>
              {showAnswer ? (
                <p className="mt-2 text-teal-100">
                  <RichText text={lesson.practiceQuestion.answer} />
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowAnswer(true)}
                  className="mt-2 rounded-lg bg-teal-300 px-3 py-1.5 text-sm font-semibold text-black"
                >
                  Reveal answer
                </button>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function CtrlButton({
  children,
  label,
  onClick,
  disabled,
  primary,
  pressed,
  className = "",
}: {
  children: React.ReactNode;
  label: string;
  onClick(): void;
  disabled?: boolean;
  primary?: boolean;
  pressed?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      className={`inline-flex h-10 min-w-10 items-center justify-center rounded-lg px-2 text-base focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300 disabled:opacity-35 ${
        primary ? "bg-amber-300 text-black hover:bg-amber-200" : pressed ? "bg-white/20 text-white" : "bg-white/8 text-white hover:bg-white/15"
      } ${className}`}
    >
      {children}
    </button>
  );
}
