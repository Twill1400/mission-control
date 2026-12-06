"use client";
import { playMessage } from "@/lib/habla/lesson";
import { speaker, useSpeaker } from "@/lib/habla/speech";
import type { ChatMessage, Correction } from "@/lib/habla/types";
import { Button, PauseIcon, PlayIcon, ReplayIcon, StopIcon } from "./ui";

function CorrectionCard({ c }: { c: Correction }) {
  const isError = c.kind === "error";
  return (
    <div className={`rounded-xl border p-3 text-sm ${isError ? "border-warn-text/30 bg-warn-bg/50" : "border-border bg-surface-2"}`}>
      <div className="mb-1.5 flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted">
        {isError ? "Correction" : "Suggestion · optional"}
        {c.mistakeId && <span className="rounded-full bg-accent-soft px-2 py-0.5 normal-case tracking-normal text-accent">Saved for review</span>}
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt className="text-muted">You said:</dt>
        <dd lang="es">“{c.original}”</dd>
        <dt className="text-muted">Try:</dt>
        <dd lang="es" className="font-medium">“{c.corrected}”</dd>
        <dt className="text-muted">Why:</dt>
        <dd>{c.explanation}</dd>
      </dl>
    </div>
  );
}

export function AudioControls({ msg, label = "coach message" }: { msg: ChatMessage; label?: string }) {
  const sp = useSpeaker();
  const mine = sp.messageId === msg.id;
  const playing = mine && (sp.status === "speaking" || sp.status === "starting");
  const paused = mine && sp.status === "paused";
  return (
    <div className="flex items-center gap-1" role="group" aria-label={`Audio for ${label}`}>
      {playing ? (
        <Button size="sm" variant="ghost" onClick={() => speaker.pause()} aria-label="Pause audio">
          <PauseIcon /> Pause
        </Button>
      ) : paused ? (
        <Button size="sm" variant="ghost" onClick={() => speaker.resume()} aria-label="Resume audio">
          <PlayIcon /> Resume
        </Button>
      ) : (
        <Button size="sm" variant="ghost" onClick={() => playMessage(msg, { force: true })} aria-label="Replay audio">
          <ReplayIcon /> Replay
        </Button>
      )}
      {(playing || paused) && (
        <Button size="sm" variant="ghost" onClick={() => speaker.stop()} aria-label="Stop audio">
          <StopIcon /> Stop
        </Button>
      )}
      {playing && (
        <span className="ml-1 inline-flex items-center gap-1 text-xs text-accent" aria-live="polite">
          <span className="h-2 w-2 animate-pulse rounded-full bg-accent" /> Speaking
        </span>
      )}
    </div>
  );
}

export function CoachBubble({ msg, showCorrections, muted }: { msg: ChatMessage; showCorrections: boolean; muted: boolean }) {
  const c = msg.coach;
  return (
    <article aria-label="Coach" className="max-w-[min(42rem,92%)] self-start">
      <div className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-accent">Coach</div>
      <div className="space-y-2.5 rounded-2xl rounded-tl-sm border border-border bg-coach p-4 shadow-sm">
        {showCorrections && c?.corrections.map((x, i) => <CorrectionCard key={i} c={x} />)}
        {c?.english_note && (
          <p className="rounded-lg bg-surface-2 px-3 py-2 text-sm">
            <span className="mr-1 font-medium text-muted">English:</span>
            {c.english_note}
          </p>
        )}
        <p lang="es" className="text-lg leading-relaxed">
          {msg.text}
        </p>
        {c?.hint && (
          <p className="rounded-lg border border-dashed border-accent/50 px-3 py-2 text-sm">
            <span className="mr-1 font-medium text-accent">Hint:</span>
            {c.hint}
          </p>
        )}
        <div className="flex items-center justify-between gap-2 border-t border-border pt-2">
          <AudioControls msg={msg} />
          {muted && <span className="text-xs text-muted">Audio muted</span>}
        </div>
      </div>
    </article>
  );
}

export function LearnerBubble({ msg }: { msg: ChatMessage }) {
  return (
    <article aria-label="You" className="max-w-[min(36rem,85%)] self-end">
      <div className="mb-1 text-right text-xs font-semibold uppercase tracking-wide text-muted">You</div>
      <div className="rounded-2xl rounded-tr-sm bg-learner p-4">
        <p lang="es" className="text-lg leading-relaxed whitespace-pre-wrap">
          {msg.text}
        </p>
        {msg.source === "voice" && (
          <p className="mt-1.5 text-xs text-muted">
            Transcribed from speech
            {typeof msg.confidence === "number" && ` · recognizer confidence ${Math.round(msg.confidence * 100)}%`}
          </p>
        )}
      </div>
    </article>
  );
}
