"use client";
import { useEffect, useRef, useState } from "react";

/** "Report a mistake" — saved with the lesson ID (and scene or message ID). */
export function ReportButton({
  lessonId,
  kind,
  sceneId,
  messageId,
  context,
  compact = false,
}: {
  lessonId: string;
  kind: "scene" | "chat";
  sceneId?: string;
  messageId?: string;
  context?: unknown;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  async function send() {
    setState("sending");
    try {
      const r = await fetch("/api/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lessonId, kind, sceneId, messageId, note, context }),
      });
      if (!r.ok) throw new Error();
      setState("sent");
      setTimeout(() => {
        setOpen(false);
        setState("idle");
        setNote("");
      }, 1200);
    } catch {
      setState("error");
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`rounded-md text-white/60 hover:text-amber-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300 ${compact ? "px-1 text-xs" : "px-2 py-1 text-sm"}`}
        aria-label={kind === "scene" ? "Report a mistake in this scene" : "Report a mistake in this answer"}
      >
        ⚑ {compact ? "Report" : <span className="hidden sm:inline">Report a mistake</span>}
      </button>
      <dialog
        ref={ref}
        onClose={() => setOpen(false)}
        className="m-auto w-[min(92vw,28rem)] rounded-xl border border-white/15 bg-[#151922] p-5 text-white backdrop:bg-black/60"
      >
        <h2 className="mb-2 text-lg font-semibold">Report a mistake</h2>
        <p className="mb-3 text-sm text-white/60">What looks wrong? Our team checks every report.</p>
        <label className="sr-only" htmlFor={`report-${sceneId ?? messageId}`}>
          Describe the mistake
        </label>
        <textarea
          id={`report-${sceneId ?? messageId}`}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={4}
          maxLength={1000}
          className="w-full rounded-lg border border-white/15 bg-black/30 p-2 text-sm outline-none focus:border-amber-300"
          placeholder="e.g. Step 2 should be 2x, not x²"
        />
        <div className="mt-3 flex items-center justify-end gap-2">
          {state === "error" && <span className="mr-auto text-sm text-rose-300">Couldn&apos;t send. Try again?</span>}
          {state === "sent" && <span className="mr-auto text-sm text-teal-300">Thanks! Report saved.</span>}
          <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-3 py-1.5 text-sm text-white/70 hover:bg-white/10">
            Cancel
          </button>
          <button
            type="button"
            onClick={send}
            disabled={state === "sending" || state === "sent"}
            className="rounded-lg bg-amber-300 px-3 py-1.5 text-sm font-semibold text-black disabled:opacity-60"
          >
            {state === "sending" ? "Sending…" : "Send report"}
          </button>
        </div>
      </dialog>
    </>
  );
}
