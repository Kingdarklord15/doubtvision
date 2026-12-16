"use client";
import { Icon } from "@/components/Icon";
import type { VoiceMode } from "@/lib/client/narration";

export const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];

const BUTTON =
  "inline-flex h-11 min-w-11 shrink-0 items-center justify-center rounded-lg px-2 font-semibold hover:bg-ink/10 disabled:opacity-35 disabled:hover:bg-transparent";

function Button({
  label,
  pressed,
  onClick,
  disabled,
  className = BUTTON,
  children,
}: {
  label: string;
  pressed?: boolean;
  onClick(): void;
  disabled?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      className={className}
    >
      {children}
    </button>
  );
}

export interface ControlsProps {
  playing: boolean;
  hasPrevious: boolean;
  hasNext: boolean;
  speed: number;
  voice: VoiceMode;
  naturalVoice: boolean;
  captions: boolean;
  onPlayPause(): void;
  onPrevious(): void;
  onNext(): void;
  onReplay(): void;
  onSpeed(speed: number): void;
  onVoice(voice: VoiceMode): void;
  onCaptions(): void;
  /** Left out where the browser can't do full screen (iPhone). */
  onFullscreen?: () => void;
}

export function Controls(p: ControlsProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-1" role="toolbar" aria-label="Player controls">
      <div className="flex items-center gap-1 max-sm:w-full max-sm:justify-center">
        <Button label="Previous scene (←)" onClick={p.onPrevious} disabled={!p.hasPrevious}>
          <Icon name="previous" />
        </Button>
        <Button
          label={p.playing ? "Pause (space)" : "Play (space)"}
          onClick={p.onPlayPause}
          className="inline-flex h-11 w-14 shrink-0 items-center justify-center rounded-lg bg-board text-chalk hover:bg-board/90"
        >
          <Icon name={p.playing ? "pause" : "play"} />
        </Button>
        <Button label="Next scene (→)" onClick={p.onNext} disabled={!p.hasNext}>
          <Icon name="next" />
        </Button>
        <Button label="Replay this scene (R)" onClick={p.onReplay}>
          <Icon name="replay" />
        </Button>
      </div>

      <div className="flex items-center gap-1 max-sm:w-full max-sm:justify-center">
        <select
          aria-label="Speed"
          title="Speed"
          value={p.speed}
          onChange={(e) => p.onSpeed(Number(e.target.value))}
          className="h-11 rounded-lg bg-transparent px-1 font-semibold hover:bg-ink/10"
        >
          {SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s}×
            </option>
          ))}
        </select>
        <select
          aria-label="Voice"
          title="Voice (M)"
          value={p.voice}
          onChange={(e) => p.onVoice(e.target.value as VoiceMode)}
          className="h-11 rounded-lg bg-transparent px-1 font-semibold hover:bg-ink/10"
        >
          {p.naturalVoice && <option value="server">Natural voice</option>}
          <option value="browser">{p.naturalVoice ? "Browser voice" : "Voice on"}</option>
          <option value="silent">Voice off</option>
        </select>
        <Button label="Captions (C)" onClick={p.onCaptions} pressed={p.captions} className={`${BUTTON} ${p.captions ? "bg-ink/10" : ""}`}>
          CC
        </Button>
        {p.onFullscreen && (
          <Button label="Full screen (F)" onClick={p.onFullscreen} className={`${BUTTON} max-sm:hidden`}>
            <Icon name="fullscreen" />
          </Button>
        )}
      </div>
    </div>
  );
}
