"use client";
import { useEffect, useState } from "react";
import { DoubtBoard } from "@/components/home/DoubtBoard";
import { Examples } from "@/components/home/Examples";
import { PastLessons } from "@/components/home/PastLessons";
import { WhichOne } from "@/components/home/WhichOne";
import { SiteHeader } from "@/components/SiteHeader";
import { clearHistory, getHistory, type HistoryItem } from "@/lib/client/history";
import { useAskDoubt } from "@/lib/client/use-ask-doubt";
import { useLevel } from "@/lib/client/use-level";

/** The home page: write a doubt on the board, pick an example, or open a past lesson. */
export default function HomePage() {
  const [doubt, setDoubt] = useState("");
  const [level, setLevel] = useLevel();
  const { ask, busy, error, question, pickMeaning } = useAskDoubt(level);
  const [pastLessons, setPastLessons] = useState<HistoryItem[]>([]);

  // Browser storage can only be read after the page has loaded.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setPastLessons(getHistory()), []);

  return (
    <>
      <SiteHeader />
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-3 pb-20 pt-1 sm:px-6 sm:pt-4">
        <DoubtBoard
          doubt={doubt}
          onDoubt={setDoubt}
          level={level}
          onLevel={setLevel}
          busy={busy}
          error={error}
          onAsk={() => ask(doubt)}
        >
          {question && (
            <WhichOne key={question.doubt} options={question.options} onPick={pickMeaning} />
          )}
        </DoubtBoard>

        <div
          className={`mt-12 grid gap-x-14 gap-y-12 ${pastLessons.length ? "lg:grid-cols-[3fr_2fr]" : ""}`}
        >
          <Examples
            disabled={busy}
            onPick={(example) => {
              setDoubt(example);
              ask(example);
            }}
          />
          {pastLessons.length > 0 && (
            <PastLessons
              lessons={pastLessons}
              onClear={() => {
                clearHistory();
                setPastLessons([]);
              }}
            />
          )}
        </div>
      </main>
    </>
  );
}
