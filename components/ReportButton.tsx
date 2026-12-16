"use client";
import { useState } from "react";
import { Icon } from "@/components/Icon";

/** "Report a mistake": saved with the lesson ID (and scene or message ID). */
export function ReportButton({
  className,
  ...about
}: {
  lessonId: string;
  kind: "scene" | "chat";
  sceneId?: string;
  messageId?: string;
  context?: unknown;
  className: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        <Icon name="flag" className="h-4 w-4" />
        <span className={about.kind === "scene" ? "sr-only sm:not-sr-only" : ""}>Report a mistake</span>
      </button>
      {open && <ReportDialog about={about} onClose={() => setOpen(false)} />}
    </>
  );
}

function ReportDialog({ about, onClose }: { about: object; onClose(): void }) {
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");

  async function send() {
    setState("sending");
    try {
      const r = await fetch("/api/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...about, note }),
      });
      if (!r.ok) throw new Error();
      setState("sent");
      setTimeout(onClose, 1200);
    } catch {
      setState("error");
    }
  }

  return (
    <dialog
      ref={(d) => {
        if (d && !d.open) d.showModal();
      }}
      onClose={onClose}
      className="paper m-auto w-[min(92vw,28rem)] rounded-xl bg-sheet p-5 text-base text-ink shadow-xl backdrop:bg-black/50"
    >
      <h2 className="text-lg font-bold">Report a mistake</h2>
      <label htmlFor="report-note" className="mb-2 mt-1 block text-ink-soft">
        What looks wrong?
      </label>
      <textarea
        id="report-note"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={4}
        maxLength={1000}
        className="w-full rounded-lg border border-ink/30 bg-white p-2"
        placeholder="e.g. Step 2 should be 2x, not x²"
      />
      <div className="mt-3 flex items-center justify-end gap-2">
        <p role="status" className="mr-auto text-sm">
          {state === "error" && "The report didn't send. Check your connection and try again."}
          {state === "sent" && "Report sent. Thank you."}
        </p>
        <button type="button" onClick={onClose} className="rounded-lg px-3 py-2 hover:bg-ink/5">
          Cancel
        </button>
        <button
          type="button"
          onClick={send}
          disabled={state === "sending" || state === "sent"}
          className="rounded-lg bg-pen px-4 py-2 font-semibold text-white hover:bg-pen/90 disabled:opacity-60"
        >
          {state === "sending" ? "Sending…" : "Send report"}
        </button>
      </div>
    </dialog>
  );
}
