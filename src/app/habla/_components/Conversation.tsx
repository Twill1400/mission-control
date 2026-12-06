"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { alsoSendToCoach, parseCommand } from "@/lib/habla/commands";
import {
  addLearnerMessage,
  CoachError,
  PHASE_LABEL,
  phaseFor,
  playMessage,
  requestCoachTurn,
  totalMinutes,
} from "@/lib/habla/lesson";
import { listener, speaker, sttSupported, useSpeaker } from "@/lib/habla/speech";
import { getData, updateSession, updateSettings } from "@/lib/habla/store";
import type { AppData, ChatMessage } from "@/lib/habla/types";
import { CoachBubble, LearnerBubble } from "./Messages";
import { SidePanel } from "./SidePanel";
import { Banner, Button, formatDuration, MicIcon, MuteIcon, SendIcon, StopIcon, VolumeIcon } from "./ui";

const LOW_CONFIDENCE = 0.7;

type CoachFailure = { message: string; code: string; reviewFocus: boolean };

export function Conversation({ data, onEnd }: { data: AppData; onEnd: () => void }) {
  const session = data.current!;
  const st = data.settings;
  const sp = useSpeaker();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<CoachFailure | null>(null);
  const [input, setInput] = useState("");
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [micError, setMicError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ text: string; confidence: number | null } | null>(null);
  const [overtimeDismissed, setOvertimeDismissed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const kicked = useRef(false);
  const prevStatus = useRef(sp.status);

  const visible = session.messages.filter((m) => !m.hidden);
  const last = session.messages.at(-1);
  const awaitingCoach = last?.role === "learner";
  const phase = phaseFor(session, data);
  const total = totalMinutes(session, st);
  const progress = Math.min(1, session.activeMs / (total * 60000));
  const overtime = session.activeMs >= total * 60000;
  const showCorrections = st.correctionTiming === "after-message";

  // ---- coach requests ----
  const ask = useCallback(async (reviewFocus = false) => {
    setPending(true);
    setFailure(null);
    try {
      const msg = await requestCoachTurn({ reviewFocus });
      playMessage(msg);
    } catch (e) {
      const err = e instanceof CoachError ? e : new CoachError("unknown", "Something went wrong.");
      setFailure({ message: err.message, code: err.code, reviewFocus });
    } finally {
      setPending(false);
    }
  }, []);

  // First coach turn (or a reply lost to a reload): ask automatically once.
  useEffect(() => {
    if (kicked.current) return;
    kicked.current = true;
    const s = getData().current;
    if (s && s.messages.length === 1 && s.messages[0].hidden) setTimeout(() => void ask(), 0);
  }, [ask]);

  // ---- active-time clock ----
  useEffect(() => {
    const t = setInterval(() => {
      if (document.hidden) return;
      updateSession((s) => {
        if (!s.paused) s.activeMs += 1000;
      });
    }, 1000);
    return () => clearInterval(t);
  }, []);

  // Keep the newest message in view.
  useEffect(() => {
    listRef.current?.lastElementChild?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [visible.length, pending]);

  // ---- sending ----
  const send = useCallback(
    (raw: string, source: "typed" | "voice", confidence: number | null) => {
      const text = raw.trim();
      if (!text || pending) return;
      setNotice(null);
      const cmd = parseCommand(text);
      const d = getData();
      const lastC = [...(d.current?.messages ?? [])].reverse().find((m) => m.role === "coach");
      if (cmd) {
        switch (cmd.type) {
          case "repeat":
            if (lastC) playMessage(lastC, { force: true });
            setNotice("Repeating the last coach message.");
            return;
          case "slower":
          case "faster": {
            const rate = Math.round(Math.max(0.5, Math.min(1.5, d.settings.speechRate + (cmd.type === "slower" ? -0.15 : 0.15))) * 100) / 100;
            updateSettings({ speechRate: rate });
            if (lastC) playMessage(lastC, { force: true });
            setNotice(`Speech speed set to ${rate}×.`);
            return;
          }
          case "pause":
            pauseLesson();
            return;
          case "end":
            onEnd();
            return;
          case "harder":
          case "easier":
            updateSession((s) => {
              s.difficulty = Math.max(-2, Math.min(2, s.difficulty + (cmd.type === "harder" ? 1 : -1)));
            });
            break;
        }
        if (!alsoSendToCoach(cmd)) return;
      }
      addLearnerMessage(text, source, confidence);
      void ask(cmd?.type === "mistakes");
    },
    [pending, ask, onEnd],
  );

  function submitTyped() {
    if (!input.trim()) return;
    send(input, "typed", null);
    setInput("");
  }

  // ---- microphone ----
  const startListening = useCallback(
    (opts: { bargeIn?: boolean } = {}) => {
      if (!opts.bargeIn) speaker.stop(); // never talk over the learner
      setMicError(null);
      setInterim("");
      setListening(true);
      listener.start(getData().settings.speechLang, {
        onSpeech: () => speaker.stop(),
        onInterim: setInterim,
        onFinal: (text, confidence) => {
          setInterim("");
          if (!text) {
            if (!opts.bargeIn) setMicError("I didn't catch anything. Try again, or type your answer.");
            return;
          }
          const s = getData().settings;
          if (s.alwaysConfirmVoice || (confidence !== null && confidence < LOW_CONFIDENCE)) {
            setConfirm({ text, confidence });
          } else {
            send(text, "voice", confidence);
          }
        },
        onError: (m) => {
          if (opts.bargeIn && m.startsWith("I didn't hear")) return;
          setMicError(m);
        },
        onEnd: () => setListening(false),
      });
    },
    [send],
  );

  function toggleMic() {
    if (listening) listener.stop();
    else startListening();
  }

  // Hands-free: listen while the coach speaks (speaking interrupts it) and after it finishes.
  useEffect(() => {
    const was = prevStatus.current;
    prevStatus.current = sp.status;
    if (!st.handsFree || session.paused || pending || confirm) return;
    if (was !== "speaking" && sp.status === "speaking" && !listening) startListening({ bargeIn: true });
    if (was === "speaking" && sp.status === "idle" && !listening) startListening({ bargeIn: true });
  }, [sp.status, st.handsFree, session.paused, pending, confirm, listening, startListening]);

  // Keyboard: Space = mic (outside text fields), Escape = stop audio / cancel listening.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el.tagName === "TEXTAREA" || el.tagName === "INPUT" || el.tagName === "SELECT" || el.isContentEditable;
      if (e.key === "Escape") {
        speaker.stop();
        if (listening) {
          listener.abort();
          setListening(false);
          setInterim("");
        }
      } else if (e.code === "Space" && !typing && el.tagName !== "BUTTON" && !session.paused) {
        e.preventDefault();
        toggleMic();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Stop everything when leaving the screen.
  useEffect(
    () => () => {
      listener.abort();
      speaker.stop();
    },
    [],
  );

  function pauseLesson() {
    speaker.stop();
    listener.abort();
    setListening(false);
    updateSession((s) => {
      s.paused = true;
    });
  }

  const rate = st.speechRate;

  return (
    <div className="flex flex-1 flex-col gap-3 py-3 lg:flex-row">
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        {/* Lesson header */}
        <div className="rounded-2xl border border-border bg-surface px-4 py-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div className="min-w-0 flex-1 basis-full sm:basis-0">
              <div className="text-xs font-medium uppercase tracking-wide text-muted">{PHASE_LABEL[phase]}</div>
              <h1 className="truncate text-base font-semibold">{session.topic || "Today's conversation"}</h1>
            </div>
            <div className="text-sm tabular-nums text-muted" aria-label="Practice time">
              {formatDuration(session.activeMs)} / {total}:00
            </div>
            <Button size="sm" onClick={pauseLesson} disabled={session.paused}>
              Pause
            </Button>
            <Button size="sm" variant="primary" onClick={onEnd} disabled={pending}>
              End session
            </Button>
          </div>
          <div
            className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2"
            role="progressbar"
            aria-label="Session progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
          >
            <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${progress * 100}%` }} />
          </div>
          {/* Audio settings */}
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <Button
              size="sm"
              variant={st.muted ? "danger" : "secondary"}
              aria-pressed={st.muted}
              onClick={() => {
                if (!st.muted) speaker.stop();
                updateSettings({ muted: !st.muted });
              }}
            >
              {st.muted ? <MuteIcon /> : <VolumeIcon />} {st.muted ? "Muted" : "Sound on"}
            </Button>
            <label className="flex items-center gap-2">
              <span className="text-muted">Speed</span>
              <input
                type="range"
                min={0.5}
                max={1.5}
                step={0.05}
                value={rate}
                onChange={(e) => updateSettings({ speechRate: Number(e.target.value) })}
                className="w-28 accent-[var(--accent)]"
                aria-valuetext={`${rate} times`}
              />
              <span className="w-10 tabular-nums">{rate.toFixed(2)}×</span>
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={st.autoPlay} onChange={(e) => updateSettings({ autoPlay: e.target.checked })} />
              Auto-play replies
            </label>
            {(sp.status === "speaking" || sp.status === "paused" || sp.status === "starting") && (
              <Button size="sm" variant="ghost" onClick={() => speaker.stop()}>
                <StopIcon /> Stop audio
              </Button>
            )}
            {session.struggleStreak >= 2 && <span className="text-xs text-muted">Slowing audio a little while we simplify.</span>}
          </div>
        </div>

        {sp.error && (
          <Banner
            tone="danger"
            actions={
              <>
                <Button size="sm" onClick={() => speaker.retry()}>Retry audio</Button>
                <Button size="sm" variant="ghost" onClick={() => speaker.clearError()}>Dismiss</Button>
              </>
            }
          >
            {sp.error}
          </Banner>
        )}
        {overtime && !overtimeDismissed && (
          <Banner
            tone="info"
            actions={
              <>
                <Button size="sm" onClick={() => { updateSession((s) => { s.extraMinutes += 5; }); setOvertimeDismissed(false); }}>
                  +5 minutes
                </Button>
                <Button size="sm" variant="primary" onClick={onEnd}>End session</Button>
                <Button size="sm" variant="ghost" onClick={() => setOvertimeDismissed(true)}>Keep going</Button>
              </>
            }
          >
            You&apos;ve reached your planned {total}{" "}minutes. Finish this exchange whenever you like.
          </Banner>
        )}

        {/* Conversation */}
        <div
          ref={listRef}
          className="flex min-h-[40vh] flex-1 flex-col gap-4 rounded-2xl px-1 py-2 [&>*]:scroll-mb-48"
          aria-live="polite"
          aria-relevant="additions"
          aria-label="Conversation"
        >
          {visible.map((m: ChatMessage) =>
            m.role === "coach" ? (
              <CoachBubble key={m.id} msg={m} showCorrections={showCorrections} muted={st.muted} />
            ) : (
              <LearnerBubble key={m.id} msg={m} />
            ),
          )}
          {pending && (
            <div className="self-start rounded-2xl border border-border bg-coach px-4 py-3 text-muted" role="status">
              <span className="inline-flex gap-1" aria-label="Coach is thinking">
                <span className="h-2 w-2 animate-bounce rounded-full bg-muted [animation-delay:-0.2s]" />
                <span className="h-2 w-2 animate-bounce rounded-full bg-muted [animation-delay:-0.1s]" />
                <span className="h-2 w-2 animate-bounce rounded-full bg-muted" />
              </span>
            </div>
          )}
        </div>

        {failure && (
          <Banner tone="danger" actions={<Button size="sm" onClick={() => void ask(failure.reviewFocus)}>Retry</Button>}>
            {failure.message}
          </Banner>
        )}
        {!pending && !failure && awaitingCoach && !session.messages.at(-1)?.hidden && (
          <Banner tone="warn" actions={<Button size="sm" onClick={() => void ask()}>Get reply</Button>}>
            The coach hasn&apos;t replied to your last message yet.
          </Banner>
        )}

        {/* Transcript confirmation */}
        {confirm && (
          <div role="dialog" aria-modal="false" aria-labelledby="confirm-title" className="rounded-2xl border-2 border-accent bg-surface p-4">
            <h2 id="confirm-title" className="font-semibold">Is this what you said?</h2>
            <p className="mt-1 text-sm text-muted">
              {confirm.confidence !== null
                ? `Speech recognition wasn't sure (${Math.round(confirm.confidence * 100)}% confidence). Nothing is corrected or saved until you confirm.`
                : "Check the transcript before it's sent."}
            </p>
            <textarea
              lang="es"
              className="mt-3 w-full rounded-xl border border-border bg-bg p-3 text-lg"
              rows={2}
              value={confirm.text}
              onChange={(e) => setConfirm({ ...confirm, text: e.target.value })}
              aria-label="Transcript"
            />
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="primary" onClick={() => { const c = confirm; setConfirm(null); send(c.text, "voice", c.confidence); }}>
                Yes, send
              </Button>
              <Button onClick={() => { setConfirm(null); startListening(); }}>Say it again</Button>
              <Button variant="ghost" onClick={() => setConfirm(null)}>Discard</Button>
            </div>
          </div>
        )}

        {/* Composer */}
        {session.paused ? (
          <div className="rounded-2xl border border-border bg-surface p-5 text-center">
            <p className="font-medium">Lesson paused</p>
            <p className="mt-1 text-sm text-muted">The timer is stopped. Your conversation is saved.</p>
            <Button className="mt-3" variant="primary" onClick={() => updateSession((s) => { s.paused = false; })}>
              Resume lesson
            </Button>
          </div>
        ) : (
          <div className="sticky bottom-0 rounded-2xl border border-border bg-surface p-3 shadow-sm">
            {listening && (
              <div className="mb-2 flex items-center gap-2 rounded-xl bg-accent-soft px-3 py-2 text-sm text-accent" role="status" aria-live="assertive">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-danger" />
                <span className="font-medium">Listening…</span>
                <span lang="es" className="min-w-0 flex-1 truncate text-text">{interim || "speak now"}</span>
                <Button size="sm" variant="ghost" onClick={() => { listener.abort(); setListening(false); setInterim(""); }}>
                  Cancel
                </Button>
              </div>
            )}
            {notice && <p className="mb-2 text-sm text-muted" role="status">{notice}</p>}
            {micError && (
              <div className="mb-2">
                <Banner tone="warn" actions={<><Button size="sm" onClick={() => startListening()}>Try again</Button><Button size="sm" variant="ghost" onClick={() => setMicError(null)}>Type instead</Button></>}>
                  {micError}
                </Banner>
              </div>
            )}
            <div className="flex items-end gap-2">
              <button
                type="button"
                onClick={toggleMic}
                disabled={!sttSupported() || !!confirm}
                aria-pressed={listening}
                aria-label={listening ? "Stop listening and send" : "Speak your answer"}
                title={sttSupported() ? "Speak (Space)" : "Speech recognition isn't available in this browser"}
                className={`grid h-14 w-14 shrink-0 place-items-center rounded-full transition disabled:opacity-40 ${
                  listening ? "bg-danger text-white ring-4 ring-danger/30" : "bg-accent text-accent-contrast hover:opacity-90"
                }`}
              >
                {listening ? <StopIcon className="h-6 w-6" /> : <MicIcon className="h-6 w-6" />}
              </button>
              <label className="sr-only" htmlFor="composer">Type your answer</label>
              <textarea
                id="composer"
                lang="es"
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    submitTyped();
                  }
                }}
                placeholder="Escribe tu respuesta… or try “Give me a hint”"
                className="max-h-40 min-h-14 flex-1 resize-y rounded-xl border border-border bg-bg px-3 py-3.5 text-lg"
              />
              <Button variant="primary" size="lg" className="h-14" onClick={submitTyped} disabled={!input.trim() || pending} aria-label="Send message">
                <SendIcon /> <span className="hidden sm:inline">Send</span>
              </Button>
            </div>
            <p className="mt-2 text-xs text-muted">
              Enter to send · Space for the mic (outside the text box) · Esc stops audio
              {!sttSupported() && " · Speech recognition isn't available here — typing works fully."}
            </p>
          </div>
        )}
      </div>
      <SidePanel data={data} />
    </div>
  );
}
