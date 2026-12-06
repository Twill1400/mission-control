"use client";
import { useEffect, useRef, useState } from "react";
import { endSession, speakSummary, startSession } from "@/lib/habla/lesson";
import { listener, speaker } from "@/lib/habla/speech";
import { getData, useAppData } from "@/lib/habla/store";
import { Conversation } from "./_components/Conversation";
import { Home, Welcome } from "./_components/Start";
import { SummaryView } from "./_components/Summary";
import { Banner } from "./_components/ui";

export default function LessonPage() {
  const data = useAppData()!;
  const [ended, setEnded] = useState<{ id: string; error: string | null } | null>(null);
  const [ending, setEnding] = useState(false);
  const autoStarted = useRef(false);

  // PWA shortcut / reminder link: /habla?start=1 starts a lesson directly.
  useEffect(() => {
    if (autoStarted.current) return;
    autoStarted.current = true;
    const params = new URLSearchParams(window.location.search);
    if (params.get("start") === "1" && !getData().current) {
      startSession();
      window.history.replaceState(null, "", "/habla");
    }
  }, []);

  async function finish() {
    if (ending) return;
    setEnding(true);
    speaker.stop();
    listener.abort();
    const res = await endSession();
    setEnding(false);
    if (res.sessionId) {
      setEnded({ id: res.sessionId, error: res.error });
      const s = getData().sessions.find((x) => x.id === res.sessionId);
      if (s?.summary && getData().settings.autoPlay) speakSummary(s.summary, getData().settings);
    }
  }

  if (ending) {
    return <p className="py-16 text-center text-muted" role="status">Wrapping up your session…</p>;
  }
  if (ended) {
    const s = data.sessions.find((x) => x.id === ended.id);
    if (s?.summary) return <SummaryView session={s} data={data} error={ended.error} onDone={() => { speaker.stop(); setEnded(null); }} />;
  }
  if (data.current) return <Conversation key={data.current.id} data={data} onEnd={finish} />;
  return (
    <>
      {!data.profile.onboarded ? <Welcome data={data} onStart={() => startSession()} /> : <Home data={data} onStart={() => startSession()} />}
      {ended && !data.sessions.find((x) => x.id === ended.id) && <Banner tone="info">Session ended.</Banner>}
    </>
  );
}
