"use client";
import { Icon } from "@/components/Icon";
import type { VoiceMode } from "@/lib/client/narration";
import { SPEEDS, type Playback } from "@/lib/client/use-playback";

interface ControlsProps {
  player: Playback;
  naturalVoice: boolean;
  captions: boolean;
  onCaptions(): void;
  /** Left out where the browser can't do full screen (iPhone). */
  onFullscreen?: () => void;
}

/** The buttons on the ledge under the board. */
export function Controls({
  player,
  naturalVoice,
  captions,
  onCaptions,
  onFullscreen,
}: ControlsProps) {
  return (
    <div
      role="toolbar"
      aria-label="Player controls"
      className="flex flex-wrap items-center justify-between gap-1 max-sm:justify-center"
    >
      <div className="flex items-center gap-1">
        <ControlButton
          label="Previous scene (←)"
          onClick={player.previous}
          disabled={!player.hasPrevious}
        >
          <Icon name="previous" />
        </ControlButton>
        <button
          type="button"
          onClick={player.playPause}
          title={player.playing ? "Pause (space)" : "Play (space)"}
          aria-label={player.playing ? "Pause (space)" : "Play (space)"}
          className="grid h-12 w-16 shrink-0 place-items-center rounded-lg bg-board text-chalk shadow-sm hover:bg-board/90"
        >
          <Icon name={player.playing ? "pause" : "play"} className="h-6 w-6" />
        </button>
        <ControlButton label="Next scene (→)" onClick={player.next} disabled={!player.hasNext}>
          <Icon name="next" />
        </ControlButton>
        <ControlButton label="Replay this scene (R)" onClick={player.replay}>
          <Icon name="replay" />
        </ControlButton>
      </div>

      <div className="flex items-center gap-1">
        <select
          aria-label="Speed"
          title="Speed"
          value={player.speed}
          onChange={(e) => player.setSpeed(Number(e.target.value))}
          className="h-11 rounded-lg bg-transparent px-1 font-semibold hover:bg-ink/10"
        >
          {SPEEDS.map((speed) => (
            <option key={speed} value={speed}>
              {speed}×
            </option>
          ))}
        </select>
        <select
          aria-label="Voice"
          title="Voice (M)"
          value={player.voice}
          onChange={(e) => player.setVoice(e.target.value as VoiceMode)}
          className="h-11 rounded-lg bg-transparent px-1 font-semibold hover:bg-ink/10"
        >
          {naturalVoice && <option value="server">Natural voice</option>}
          <option value="browser">{naturalVoice ? "Browser voice" : "Voice on"}</option>
          <option value="silent">Voice off</option>
        </select>
        <ControlButton label="Captions (C)" onClick={onCaptions} pressed={captions}>
          CC
        </ControlButton>
        {onFullscreen && (
          <ControlButton label="Full screen (F)" onClick={onFullscreen}>
            <Icon name="fullscreen" />
          </ControlButton>
        )}
      </div>
    </div>
  );
}

interface ControlButtonProps {
  label: string;
  onClick(): void;
  disabled?: boolean;
  /** For on/off buttons: is it on now? */
  pressed?: boolean;
  children: React.ReactNode;
}

function ControlButton({ label, onClick, disabled, pressed, children }: ControlButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      className={`grid h-11 min-w-11 shrink-0 place-items-center rounded-lg px-2 font-semibold hover:bg-ink/10 disabled:opacity-35 ${
        pressed ? "bg-ink/10" : ""
      }`}
    >
      {children}
    </button>
  );
}
