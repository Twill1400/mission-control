"use client";
import { speakSummary } from "@/lib/habla/lesson";
import { speaker, useSpeaker } from "@/lib/habla/speech";
import type { AppData, Session } from "@/lib/habla/types";
import { Banner, Button, Card, minutesLabel, PlayIcon, StopIcon } from "./ui";

export function SummaryView({ session, data, error, onDone }: { session: Session; data: AppData; error: string | null; onDone: () => void }) {
  const sum = session.summary!;
  const sp = useSpeaker();
  const playing = sp.messageId === "summary" && sp.status !== "idle";
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 py-8">
      <h1 className="text-3xl font-semibold tracking-tight">Session complete</h1>
      {error && <Banner tone="warn">The spoken recap couldn&apos;t be generated ({error}). Everything below comes from your saved session.</Banner>}
      <Card>
        <div className="flex items-center justify-between">
          <div>
            <div className="text-sm text-muted">Practice time</div>
            <div className="text-2xl font-semibold">{minutesLabel(sum.practiceMs)}</div>
          </div>
          {(sum.recap || sum.recap_native) && (
            <Button onClick={() => (playing ? speaker.stop() : speakSummary(sum, data.settings))}>
              {playing ? <StopIcon /> : <PlayIcon />} {playing ? "Stop" : "Play recap"}
            </Button>
          )}
        </div>
        {sum.recap && <p lang="es" className="mt-4 text-lg">{sum.recap}</p>}
        {sum.recap_native && <p className="mt-1 text-muted">{sum.recap_native}</p>}
      </Card>
      <Card>
        <h2 className="font-semibold">Useful phrases</h2>
        {sum.phrases.length ? (
          <ul className="mt-2 space-y-1.5">
            {sum.phrases.map((p) => (
              <li key={p.phrase}>
                <span lang="es" className="font-medium">{p.phrase}</span> <span className="text-muted">— {p.meaning}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-muted">No phrases were recorded this time.</p>
        )}
      </Card>
      <Card>
        <h2 className="font-semibold">Important corrections</h2>
        {sum.corrections.length ? (
          <ul className="mt-2 space-y-2">
            {sum.corrections.map((c, i) => (
              <li key={i} className="text-sm">
                <span lang="es" className="text-muted line-through">{c.original}</span> →{" "}
                <span lang="es" className="font-medium">{c.corrected}</span>
                <div className="text-muted">{c.explanation}</div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-muted">No errors were saved this session.</p>
        )}
        {sum.corrections.length > 0 && <p className="mt-3 text-sm text-muted">These are scheduled for review in about a day.</p>}
      </Card>
      {sum.next_focus && (
        <Card>
          <h2 className="font-semibold">Next session&apos;s focus</h2>
          <p className="mt-1">{sum.next_focus}</p>
        </Card>
      )}
      <Button variant="primary" onClick={onDone}>Done</Button>
    </div>
  );
}
