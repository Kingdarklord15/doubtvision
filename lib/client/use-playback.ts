"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  prefetchAudio,
  preloadVoices,
  speak,
  splitSentences,
  type VoiceMode,
} from "@/lib/client/narration";
import type { VerifiedScene } from "@/lib/schema/lesson";

export const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];
const DEFAULT_SPEED = 1.25;

function savedSpeed(): number {
  try {
    const speed = Number(localStorage.getItem("dv:speed"));
    return SPEEDS.includes(speed) ? speed : DEFAULT_SPEED;
  } catch {
    return DEFAULT_SPEED;
  }
}

interface PlaybackOptions {
  /** undefined = that scene is still being made. */
  scenes: (VerifiedScene | undefined)[];
  autoPlay: boolean;
  /** The server has a natural voice we can use. */
  naturalVoice: boolean;
}

/**
 * The engine of the lesson player: which scene is on, which sentence is being
 * spoken, and play / pause / next. LessonPlayer only draws what this returns.
 *
 * The voice is the clock. When a scene's last sentence ends, the next scene starts.
 */
export function usePlayback({ scenes, autoPlay, naturalVoice }: PlaybackOptions) {
  const [index, setIndex] = useState(0);
  const [sentence, setSentence] = useState(0);
  const [playing, setPlaying] = useState(autoPlay);
  const [started, setStarted] = useState(autoPlay);
  const [finished, setFinished] = useState(false);
  const [takes, setTakes] = useState(0); // +1 = say the current scene again from the start
  const [speed, setSpeedState] = useState(DEFAULT_SPEED);
  const [voice, setVoice] = useState<VoiceMode>("browser");

  const scene = scenes[index];
  const narration = scene?.narration ?? "";
  const sentences = useMemo(() => (narration ? splitSentences(narration) : []), [narration]);
  const nextNarration = scenes[index + 1]?.narration;

  // Things only the browser knows: the student's saved speed and the voices it has.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSpeedState(savedSpeed());
    preloadVoices();
  }, []);

  // Prefer the natural voice once we know the server has one.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (naturalVoice) setVoice((v) => (v === "browser" ? "server" : v));
  }, [naturalVoice]);

  // Get the natural voice ready for this scene and the next one.
  useEffect(() => {
    if (voice !== "server") return;
    prefetchAudio(sentences);
    if (nextNarration) prefetchAudio(splitSentences(nextNarration));
  }, [voice, sentences, nextNarration]);

  // Latest values for the speaking effect below, which must not restart when they change.
  const latest = useRef({ sentence, total: scenes.length });
  useEffect(() => {
    latest.current = { sentence, total: scenes.length };
  }, [sentence, scenes.length]);

  // Speak the current scene, then move on.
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
  }, [playing, sentences, index, speed, voice, takes]);

  // We were waiting for one more scene, but the lesson turned out to be complete.
  useEffect(() => {
    if (scenes.length && index > scenes.length - 1) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setIndex(scenes.length - 1);
      setPlaying(false);
      setFinished(true);
    }
  }, [index, scenes.length]);

  function goTo(scene: number) {
    setIndex(Math.max(0, Math.min(scenes.length - 1, scene)));
    setSentence(0);
    setTakes((n) => n + 1);
    setFinished(false);
  }

  function playPause() {
    setStarted(true);
    if (finished) goTo(0);
    setPlaying(!playing);
  }

  function replay() {
    setStarted(true);
    setPlaying(true);
    goTo(index);
  }

  function setSpeed(next: number) {
    setSpeedState(next);
    try {
      localStorage.setItem("dv:speed", String(next));
    } catch {
      /* storage is blocked: the choice lasts until the page closes */
    }
  }

  function toggleMute() {
    setVoice((v) => (v !== "silent" ? "silent" : naturalVoice ? "server" : "browser"));
  }

  return {
    index,
    scene,
    playing,
    started,
    speed,
    voice,
    /** The words being spoken now. */
    caption: sentences[sentence] ?? "",
    /** 0..1 through the scene. Before the lesson starts and after it ends, scenes are shown complete. */
    progress: started && !finished && sentences.length ? (sentence + 1) / sentences.length : 1,
    hasPrevious: index > 0,
    hasNext: !!scenes[index + 1],
    goTo,
    next: () => scenes[index + 1] && goTo(index + 1),
    previous: () => goTo(index - 1),
    playPause,
    pause: () => setPlaying(false),
    replay,
    setSpeed,
    setVoice,
    toggleMute,
  };
}

export type Playback = ReturnType<typeof usePlayback>;
