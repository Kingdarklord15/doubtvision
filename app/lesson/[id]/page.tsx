"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, use, useCallback, useEffect, useRef, useState } from "react";
import { ChatPanel, type AskRequest } from "@/components/chat/ChatPanel";
import { DemoBanner, usePublicConfig } from "@/components/DemoBanner";
import { LessonPlayer } from "@/components/player/LessonPlayer";
import { getLocalLesson, saveLessonLocally } from "@/lib/client/history";
import type { LessonEvent } from "@/lib/schema/events";
import type { Lesson, Level, VerifiedScene } from "@/lib/schema/lesson";

type Meta = Omit<Lesson, "scenes">;

export default function LessonPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<Loading message="Loading…" />}>
      <KeyedLessonView params={params} />
    </Suspense>
  );
}

/**
 * Next.js keeps visited pages alive (React <Activity>), so a second doubt would
 * otherwise reuse the first lesson's state. Keying by the request forces a fresh view.
 */
function KeyedLessonView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const search = useSearchParams();
  const requestKey = id === "new" ? `new?${search.toString()}` : id;
  return <LessonView key={requestKey} params={params} />;
}

function LessonView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const search = useSearchParams();
  const cfg = usePublicConfig();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [scenes, setScenes] = useState<(VerifiedScene | undefined)[]>([]);
  const [status, setStatus] = useState("Understanding your doubt…");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [sceneIndex, setSceneIndex] = useState(0);
  const [ask, setAsk] = useState<AskRequest | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    if (id !== "new") {
      const local = getLocalLesson(id);
      const show = (l: Lesson) => {
        const { scenes: sc, ...m } = l;
        setMeta(m);
        setScenes(sc);
        setDone(true);
      };
      if (local) return show(local);
      fetch(`/api/lesson/${id}`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error("This lesson isn't saved anymore. Please ask your doubt again."))))
        .then(show)
        .catch((e) => setError(e.message));
      return;
    }

    const d = search.get("d") ?? "";
    const m = search.get("m") ?? d;
    const k = search.get("k") ?? m;
    const l = (search.get("l") ?? "class12") as Level;
    if (!d) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reading URL params once on mount
      setError("No doubt given. Go back and type one.");
      return;
    }

    (async () => {
      let metaLocal: Meta | null = null;
      const collected: VerifiedScene[] = [];
      try {
        const res = await fetch("/api/lesson", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ doubt: d, meaning: m, topicKey: k, level: l, language: "en" }),
        });
        if (!res.ok || !res.body) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.error ?? "Couldn't start the lesson.");
        }
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
        for (;;) {
          const { done: end, value } = await reader.read();
          if (end) break;
          buf += dec.decode(value, { stream: true });
          let nl: number;
          while ((nl = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            const ev = JSON.parse(line) as LessonEvent;
            if (ev.type === "status") setStatus(ev.message);
            else if (ev.type === "meta") {
              const first = !metaLocal;
              metaLocal = ev.lesson;
              setMeta(ev.lesson);
              // Known count (cache) → fixed slots; streaming → one "coming next" slot that grows.
              if (ev.sceneCount !== undefined) {
                const count = ev.sceneCount;
                setScenes((s) => Array.from({ length: count }, (_, i) => s[i]));
              } else if (first) setScenes([undefined]);
            } else if (ev.type === "scene") {
              collected[ev.index] = ev.scene;
              setScenes((s) => {
                const n = [...s];
                n[ev.index] = ev.scene;
                // While streaming, keep one empty slot after the newest scene ("Checking next scene…").
                if (ev.index + 1 >= n.length && ev.index + 1 < 8) n.push(undefined);
                return n;
              });
            } else if (ev.type === "error") throw new Error(ev.message);
            else if (ev.type === "done") {
              setDone(true);
              setScenes((s) => s.slice(0, ev.sceneCount));
              if (metaLocal) saveLessonLocally({ ...metaLocal, scenes: collected });
            }
          }
        }
      } catch (e) {
        setError((e as Error).message);
      }
    })();
  }, [id, search]);

  const onAsk = useCallback((i: number) => {
    setSceneIndex(i);
    setAsk({ sceneIndex: i, nonce: Date.now() });
    setChatOpen(true);
  }, []);

  if (error) {
    return (
      <Shell>
        <div className="mx-auto mt-20 max-w-md text-center" role="alert">
          <p className="mb-4 text-lg text-white">{error}</p>
          <Link href="/" className="rounded-xl bg-amber-300 px-4 py-2 font-semibold text-black">
            Ask a doubt
          </Link>
        </div>
      </Shell>
    );
  }
  if (!meta) return <Loading message={status} />;

  const lesson = { ...meta, scenes } as Lesson & { scenes: (VerifiedScene | undefined)[] };

  return (
    <Shell>
      <div className="flex min-h-0 flex-1 gap-4 p-3 pb-24 lg:p-4">
        <div className="min-w-0 flex-1">
          <LessonPlayer
            lesson={meta}
            scenes={scenes}
            statusMessage={done ? undefined : status}
            serverTts={cfg?.serverTts}
            onAsk={onAsk}
            onSceneChange={setSceneIndex}
          />
        </div>
        {/* Desktop: side panel */}
        <div className="hidden w-[24rem] shrink-0 lg:block" style={{ height: "calc(100vh - 6rem)" }}>
          <ChatPanel lesson={lesson} sceneIndex={sceneIndex} ask={ask} />
        </div>
      </div>

      {/* Mobile: slide-up sheet */}
      <div className="lg:hidden">
        {!chatOpen && (
          <button
            type="button"
            onClick={() => setChatOpen(true)}
            className="fixed bottom-4 right-4 z-30 rounded-full bg-amber-300 px-4 py-3 font-semibold text-black shadow-lg"
          >
            💬 Ask tutor
          </button>
        )}
        <div
          className={`fixed inset-x-0 bottom-0 z-40 h-[75vh] transition-transform duration-300 ${chatOpen ? "translate-y-0" : "translate-y-full"}`}
          aria-hidden={!chatOpen}
          inert={!chatOpen}
        >
          <ChatPanel lesson={lesson} sceneIndex={sceneIndex} ask={ask} onClose={() => setChatOpen(false)} />
        </div>
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <DemoBanner />
      <header className="flex items-center justify-between border-b border-white/5 px-4 py-2">
        <Link href="/" className="font-bold text-white">
          Doubt<span className="text-amber-300">Vision</span>
        </Link>
        <Link href="/" className="rounded-lg px-3 py-1 text-sm text-white/70 hover:bg-white/10">
          + New doubt
        </Link>
      </header>
      <main id="main" className="flex min-h-0 flex-1 flex-col">
        {children}
      </main>
    </>
  );
}

function Loading({ message }: { message: string }) {
  const steps = ["Understanding your doubt…", "Writing script…", "Checking math…", "Ready"];
  const at = Math.max(0, steps.findIndex((s) => s === message));
  return (
    <Shell>
      <div className="mx-auto mt-24 flex max-w-sm flex-col items-center gap-4" role="status" aria-live="polite">
        <div className="h-10 w-10 animate-spin rounded-full border-2 border-white/15 border-t-amber-300" aria-hidden />
        <ol className="space-y-1 text-center">
          {steps.slice(0, 3).map((s, i) => (
            <li key={s} className={i === at ? "text-white" : i < at ? "text-white/40 line-through" : "text-white/30"}>
              {s}
            </li>
          ))}
        </ol>
      </div>
    </Shell>
  );
}
