"use client";
import Link from "next/link";
import { useState } from "react";
import { pickDue } from "@/lib/habla/srs";
import { listener, speaker, sttSupported, ttsSupported, useSpeaker } from "@/lib/habla/speech";
import type { AppData } from "@/lib/habla/types";
import { Banner, Button, Card, MicIcon, PlayIcon } from "./ui";

export function Welcome({ data, onStart }: { data: AppData; onStart: () => void }) {
  const st = data.settings;
  const sp = useSpeaker();
  const [audio, setAudio] = useState<"untested" | "ok" | "no">("untested");
  const [mic, setMic] = useState<{ status: "untested" | "listening" | "ok" | "error"; text: string }>({ status: "untested", text: "" });

  function testAudio() {
    speaker.speak(
      "audio-test",
      [{ text: "Hola. ¿Me escuchas bien?", lang: st.speechLang, voiceURI: st.voiceURI }],
      st.speechRate,
    );
  }

  function testMic() {
    speaker.stop();
    setMic({ status: "listening", text: "" });
    listener.start(st.speechLang, {
      onInterim: (t) => setMic({ status: "listening", text: t }),
      onFinal: (t) => setMic(t ? { status: "ok", text: t } : { status: "error", text: "I didn't catch anything. Try again — or skip and type." }),
      onError: (m) => setMic({ status: "error", text: m }),
      onEnd: () => setMic((m) => (m.status === "listening" ? { status: "error", text: "Nothing was heard." } : m)),
    });
  }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 py-8">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">¡Hola! Welcome to Habla.</h1>
        <p className="mt-2 text-lg text-muted">
          Short spoken conversations in {st.targetLanguage}. Every coach reply appears as text and is read aloud. You can answer by speaking or typing.
        </p>
      </div>

      <Card>
        <h2 className="font-semibold">1 · Can you hear the coach?</h2>
        {!ttsSupported() ? (
          <p className="mt-2 text-sm text-danger">This browser can&apos;t play speech. You can still use the app with text only.</p>
        ) : (
          <>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button onClick={testAudio}>
                <PlayIcon /> Play test sentence
              </Button>
              <Button variant={audio === "ok" ? "primary" : "secondary"} onClick={() => setAudio("ok")} aria-pressed={audio === "ok"}>
                I heard it
              </Button>
              <Button variant="ghost" onClick={() => setAudio("no")} aria-pressed={audio === "no"}>
                I didn&apos;t hear anything
              </Button>
            </div>
            <p lang="es" className="mt-2 text-sm text-muted">Test sentence: “Hola. ¿Me escuchas bien?”</p>
            {sp.error && sp.messageId === "audio-test" && <div className="mt-2"><Banner tone="danger">{sp.error}</Banner></div>}
            {audio === "no" && (
              <div className="mt-2">
                <Banner tone="warn">
                  Check your volume and output device, then try again. You can pick a different Spanish voice in{" "}
                  <Link className="underline" href="/habla/settings">Settings</Link>. Text always stays on screen, so you can continue without audio.
                </Banner>
              </div>
            )}
          </>
        )}
      </Card>

      <Card>
        <h2 className="font-semibold">2 · Can the coach hear you?</h2>
        {!sttSupported() ? (
          <p className="mt-2 text-sm text-muted">Speech recognition isn&apos;t available in this browser (it works in Chrome and Safari). You can type all your answers.</p>
        ) : (
          <>
            <p className="mt-1 text-sm text-muted">
              Your browser will ask for microphone permission. Say: <span lang="es" className="font-medium text-text">“Hola, me llamo …”</span>
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button onClick={mic.status === "listening" ? () => listener.stop() : testMic}>
                <MicIcon /> {mic.status === "listening" ? "Stop" : "Test microphone"}
              </Button>
            </div>
            {mic.status === "listening" && (
              <p className="mt-2 text-sm text-accent" role="status">Listening… <span lang="es" className="text-text">{mic.text}</span></p>
            )}
            {mic.status === "ok" && (
              <p className="mt-2 text-sm" role="status">
                Heard: <span lang="es" className="font-medium">“{mic.text}”</span>{" "}— microphone works.
              </p>
            )}
            {mic.status === "error" && <div className="mt-2"><Banner tone="warn">{mic.text}</Banner></div>}
          </>
        )}
      </Card>

      <Card>
        <h2 className="font-semibold">3 · Your first session</h2>
        <p className="mt-1 text-sm text-muted">
          {`About{" "}${st.dailyMinutes} minutes.`} The coach asks a few questions about why you&apos;re learning, then 5 short questions that get gradually
          harder to make a provisional level estimate. Your self-reported level ({st.selfLevel}) stays as you set it.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="primary" size="lg" onClick={onStart}>
            Start first session
          </Button>
          <span className="self-center text-sm text-muted">Audio and mic checks are optional — you can type the whole time.</span>
        </div>
      </Card>
    </div>
  );
}

export function Home({ data, onStart }: { data: AppData; onStart: () => void }) {
  const st = data.settings;
  const due = pickDue(data.mistakes);
  const lastDone = [...data.sessions].reverse().find((s) => s.summary);
  const est = data.profile.coachLevel;
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 py-8">
      <h1 className="text-3xl font-semibold tracking-tight">Today&apos;s conversation</h1>
      <Card>
        <ul className="space-y-1.5 text-muted">
          <li>
            <span className="font-medium text-text">{st.dailyMinutes} minutes</span>{" "}— a short warm-up, conversation about your goals and interests, then 3 useful phrases.
          </li>
          <li>
            {due.length ? (
              <>
                <span className="font-medium text-text">{due.length} earlier mistake{due.length > 1 ? "s" : ""}</span>{" "}to revisit naturally.
              </>
            ) : (
              "No reviews due today."
            )}
          </li>
          {lastDone?.summary?.next_focus && (
            <li>
              Focus from last time: <span className="text-text">{lastDone.summary.next_focus}</span>
            </li>
          )}
        </ul>
        <Button className="mt-5" variant="primary" size="lg" onClick={onStart}>
          Start lesson
        </Button>
      </Card>
      <Card>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Level</h2>
        <dl className="mt-2 grid grid-cols-2 gap-3">
          <div>
            <dt className="text-sm text-muted">You reported</dt>
            <dd className="text-2xl font-semibold">{st.selfLevel}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted">Coach&apos;s provisional estimate</dt>
            <dd className="text-2xl font-semibold">
              {est ? est.level : "—"}
              {est && <span className="ml-2 text-sm font-normal text-muted">{est.confidence} confidence</span>}
            </dd>
          </div>
        </dl>
      </Card>
    </div>
  );
}
