"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, use, useCallback, useEffect, useRef, useState } from "react";
import { ChatPanel, type AskRequest } from "@/components/chat/ChatPanel";
import { Icon } from "@/components/Icon";
import { LessonPlayer } from "@/components/player/LessonPlayer";
import { SiteHeader } from "@/components/SiteHeader";
import {
  findLocalLesson,
  getLocalLesson,
  historyKey,
  saveLessonLocally,
} from "@/lib/client/history";
import { forgetJustAsked, wasJustAsked } from "@/lib/client/just-asked";
import { usePublicConfig } from "@/lib/client/public-config";
import { streamLesson } from "@/lib/client/stream-lesson";
import type { Lesson, VerifiedScene } from "@/lib/schema/lesson";

type Meta = Omit<Lesson, "scenes">;

export default function LessonPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<SiteHeader />}>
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
  const search = useSearchParams().toString();
  return <LessonView key={`${id}?${id === "new" ? search : ""}`} id={id} search={search} />;
}

function LessonView({ id, search }: { id: string; search: string }) {
  const naturalVoice = usePublicConfig()?.serverTts;
  const [meta, setMeta] = useState<Meta | null>(null);
  const [scenes, setScenes] = useState<(VerifiedScene | undefined)[]>([undefined]);
  const [status, setStatus] = useState<string | undefined>("Writing your lesson…");
  const [error, setError] = useState("");
  const [sceneIndex, setSceneIndex] = useState(0);
  const [ask, setAsk] = useState<AskRequest | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const started = useRef(false);
  const [autoPlay] = useState(() => id === "new" && wasJustAsked());
  useEffect(forgetJustAsked, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const show = ({ scenes: all, ...rest }: Lesson) => {
      setMeta(rest);
      setScenes(all);
      setStatus(undefined);
    };

    async function open() {
      if (id !== "new") {
        const local = getLocalLesson(id);
        if (local) return show(local);
        const res = await fetch(`/api/lesson/${id}`);
        if (!res.ok)
          throw new Error(
            "This lesson isn't saved any more. Ask your doubt again to get a new one.",
          );
        return show(await res.json());
      }

      const q = new URLSearchParams(search);
      const doubt = q.get("d") ?? "";
      if (!doubt) throw new Error("There is no doubt to explain yet. Type one to start.");
      const meaning = q.get("m") ?? doubt;
      const topicKey = q.get("k") ?? meaning;
      const level = q.get("l") ?? "class12";
      const key = historyKey(topicKey, level);

      const local = findLocalLesson(key);
      if (local) return show(local);

      const { lesson, complete } = await streamLesson(
        { doubt, meaning, topicKey, level },
        { onStatus: setStatus, onMeta: setMeta, onScenes: setScenes },
      );
      setStatus(undefined);
      if (complete) saveLessonLocally(lesson, key);
    }
    open().catch((e) => setError((e as Error).message));
  }, [id, search]);

  const onAsk = useCallback((i: number) => {
    setAsk({ sceneIndex: i, nonce: Date.now() });
    setChatOpen(true);
  }, []);
  const closeChat = useCallback(() => setChatOpen(false), []);

  if (error) {
    return (
      <>
        <SiteHeader />
        <main id="main" className="mx-auto mt-16 max-w-md px-4 text-center">
          <p role="alert" className="mb-5 text-lg">
            {error}
          </p>
          <Link
            href="/"
            className="inline-block rounded-lg bg-pen px-5 py-3 font-semibold text-white hover:bg-pen/90"
          >
            Ask a doubt
          </Link>
        </main>
      </>
    );
  }

  return (
    <div className="flex flex-col lg:h-dvh">
      <SiteHeader>
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1 leading-tight max-sm:hidden">
            <p className="truncate font-bold">{meta?.title}</p>
            <p className="truncate text-sm text-ink-soft">{meta?.assumedMeaning}</p>
          </div>
          <Link
            href="/"
            className="ml-auto shrink-0 rounded-lg px-3 py-2 font-semibold text-pen hover:bg-pen/10"
          >
            New doubt
          </Link>
        </div>
      </SiteHeader>

      <main id="main" className="flex min-h-0 flex-1 gap-4 px-3 pb-3 lg:px-6 lg:pb-6">
        <div className="flex min-w-0 flex-1 flex-col gap-3 lg:overflow-y-auto lg:p-0.5">
          {meta && <p className="font-bold sm:hidden">{meta.title}</p>}
          {meta?.visualLimitations && <p className="text-ink-soft">{meta.visualLimitations}</p>}
          <LessonPlayer
            lesson={meta}
            scenes={scenes}
            status={status}
            naturalVoice={naturalVoice}
            autoPlay={autoPlay}
            onAsk={onAsk}
            onSceneChange={setSceneIndex}
          />
          <button
            type="button"
            onClick={() => setChatOpen(true)}
            className="flex items-center justify-center gap-2 rounded-lg bg-pen px-4 py-3 text-lg font-semibold text-white lg:hidden"
          >
            <Icon name="chat" />
            Ask the tutor
          </button>
        </div>

        {/* One chat: a side panel on laptops, a slide-up sheet on phones. */}
        <div
          className={`z-30 max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:h-[78dvh] max-lg:transition-[translate,visibility] max-lg:duration-300 lg:w-[23rem] lg:shrink-0 ${
            chatOpen ? "" : "max-lg:invisible max-lg:translate-y-full"
          }`}
        >
          {meta && (
            <ChatPanel
              lesson={{ ...meta, scenes }}
              sceneIndex={sceneIndex}
              ask={ask}
              onClose={closeChat}
            />
          )}
        </div>
      </main>
    </div>
  );
}
